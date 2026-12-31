/**
 * Creating and rescheduling appointments on the doctor's shared timeline.
 * Used by the app (User), the doctor panel and the admin panel.
 */
const moment = require("moment-timezone");
const Booking = require("../models/Booking");
const Slot = require("../models/Slot");
const User = require("../models/User");
const S = require("./schedule");
const P = require("./payments");

const MODES = ["Clinic", "Online", "Home"];
const CLOSED = ["Completed", "Cancelled", "cancelled", "No-Show"];
const USER_RESCHEDULE_HOURS = 24;
const err = (message, status = 400) => ({ error: message, status });

/**
 * Work out the time asked for: a weekly slot (slot_id) or, for staff only, a custom time.
 * -> { info, startMin, endMin, slotId, clinic } | { error }
 */
async function resolveTime({ doctor, date, slot_id, start_time, end_time, duration, clinic_id, allowCustom }) {
    const info = date ? S.dayInfo(date) : null;
    if (!info) return err("A valid date is required");
    const doctorClinics = S.doctorClinicIds(doctor);
    if (slot_id) {
        const t = await S.templateSlot(slot_id, doctor._id);
        if (!t) return err("Slot not found for this doctor");
        if (t.slot.weekdayName !== info.weekday) return err(`This slot is for ${t.slot.weekdayName}, not ${info.weekday}`);
        if (t.slot.date && moment(t.slot.date).valueOf() !== info.day.valueOf()) return err("This slot is not for the chosen date");
        if (clinic_id && String(clinic_id) !== S.idStr(t.slot.clinic)) return err("This slot belongs to another clinic");
        return { info, startMin: t.startMin, endMin: t.endMin, slotId: t.slot._id, clinic: S.idStr(t.slot.clinic) };
    }
    if (!allowCustom) return err("slot_id is required");
    const startMin = S.toMin(start_time);
    let endMin = S.toMin(end_time);
    if (Number.isNaN(endMin) && Number(duration) > 0) endMin = startMin + Number(duration);
    if (Number.isNaN(startMin) || Number.isNaN(endMin) || startMin >= endMin) return err("Choose a valid start and end time");
    if (endMin > 24 * 60) return err("The appointment must end on the same day");
    const clinic = clinic_id ? String(clinic_id) : doctorClinics[0] || null;
    if (clinic && !doctorClinics.includes(clinic)) return err("The doctor is not linked to this clinic", 403);
    return { info, startMin, endMin, slotId: null, clinic };
}

/** Find or register the patient for a doctor/admin-created appointment. */
async function resolvePatient({ patient_id, patient }) {
    if (patient_id) {
        if (!S.isId(patient_id)) return err("Invalid patient");
        const u = await User.findOne({ _id: patient_id, role: "User" }).select("_id name mobile").lean();
        return u ? { user: u } : err("Patient not found", 404);
    }
    const name = String(patient?.name || "").trim();
    const mobile = String(patient?.mobile || "").replace(/\D/g, "");
    if (!name || mobile.length !== 10) return err("Enter the patient's name and a 10-digit mobile number");
    const existing = await User.findOne({ mobile }).select("_id name mobile role").lean();
    if (existing) {
        if (existing.role !== "User") return err("This mobile number belongs to a staff account");
        return { user: existing, existing: true };
    }
    const last = await User.findOne({ role: "User" }).sort({ request_id: -1 }).select("request_id").lean();
    const request_id = (last?.request_id || 0) + 1;
    const gender = ["Male", "Female", "Other"].includes(patient?.gender) ? patient.gender : null;
    const dob = patient?.dob && moment(patient.dob, "YYYY-MM-DD", true).isValid() ? moment.tz(patient.dob, S.TZ).toDate() : undefined;
    const u = await User.create({
        name, mobile, gender, ...(dob ? { dob } : {}), role: "User", request_id,
        custom_request_id: "USER" + String(request_id).padStart(10, "0"),
        slug: `user-${request_id}`,
    });
    return { user: { _id: u._id, name: u.name, mobile: u.mobile }, created: true };
}

/**
 * Create an appointment.
 * actor: req.user.  paid=false -> no payment needed (doctor/admin bookings).
 */
async function createAppointment(actor, body, { paid }) {
    const role = actor.role;
    const doctorId = role === "Doctor" ? actor._id : body.doctor_id || body.doctor;
    if (!S.isId(doctorId)) return err("Doctor is required");
    const doctor = role === "Doctor" ? actor : await User.findOne({ _id: doctorId, role: "Doctor" }).select("clinic clinics category_fee consultation_charge online_fee offline_fee name").lean();
    if (!doctor) return err("Doctor not found", 404);
    if (role === "Clinic" && !S.doctorClinicIds(doctor).includes(String(actor._id))) return err("Doctor does not belong to your clinic", 403);

    const mode = body.mode || (role === "User" ? "Online" : "Clinic");
    if (!MODES.includes(mode)) return err(`Mode must be one of ${MODES.join(", ")}`);

    const t = await resolveTime({
        doctor, date: body.booking_date || body.date, slot_id: body.slot_id,
        start_time: body.start_time, end_time: body.end_time, duration: body.duration,
        clinic_id: role === "Clinic" ? actor._id : body.clinic_id, allowCustom: role !== "User",
    });
    if (t.error) return t;
    if (mode !== "Online" && !t.clinic) return err("Choose the clinic for this appointment");

    let userId;
    if (role === "User") userId = actor._id;
    else {
        const p = await resolvePatient(body);
        if (p.error) return p;
        userId = p.user._id;
    }

    if (role === "User" && S.istDateTime(t.info.ymd, S.toHHmm(t.startMin)) <= new Date()) return err("This time has already passed. Choose another time.");

    // paid: true = app booking. The fee comes from the doctor, never from the client.
    const fee = paid ? P.feeOf(doctor, body.service, mode) : null;
    const payment = !paid ? { status: "booked", payment_status: "Not required" }
        : fee === 0 ? { status: "booked", payment_status: "Not required", fee }
            : fee === null ? { status: "booked", payment_status: "Pay at clinic" }
                : { status: "pending", payment_status: "Pending", fee };
    // apps from before online payment don't send a key; their bookings are not released
    if (body.request_key) payment.request_key = String(body.request_key).slice(0, 80);
    if (payment.status === "pending" && payment.request_key && P.enabled()) {
        payment.pay_before = moment.min(moment().add(P.HOLD_MINUTES, "minutes"), moment(S.istDateTime(t.info.ymd, S.toHHmm(t.startMin)))).toDate();
    }

    const r = await S.reserve({ doctor: doctor._id, clinic: t.clinic, date: t.info, startMin: t.startMin, endMin: t.endMin, slotId: t.slotId });
    if (r.error) return err(r.error, 409);

    const start_at = S.istDateTime(t.info.ymd, S.toHHmm(t.startMin));
    const end_at = S.istDateTime(t.info.ymd, S.toHHmm(t.endMin));
    try {
        const booking = await Booking.create({
            request_id: (await Booking.countDocuments()) + 1,
            clinic: t.clinic, mode, user: userId, doctor: doctor._id,
            service: S.isId(body.service) ? body.service : null,
            booking_date: t.info.day, start_at, end_at,
            duration: t.endMin - t.startMin,
            booked_slot: r.block._id,
            language: body.language || undefined,
            address: body.address || undefined,
            notes: body.notes ? String(body.notes).slice(0, 1000) : null,
            ...payment,
            created_by: actor._id, created_by_role: role,
        });
        return { booking };
    } catch (e) {
        await Slot.deleteOne({ _id: r.block._id });
        throw e;
    }
}

/** Booking fields a patient can never send to the reschedule endpoint. */
const USER_LOCKED_FIELDS = [
    "status", "payment_status", "gateway_order_id", "payment_gateway_request", "payment_gateway_response",
    "consultation_charge", "amount", "fee", "price", "discount", "voucher", "promo_code",
    "pay_before", "paid_at", "payment_id", "request_key",
    "user", "doctor", "doctor_id", "service", "booked_slot", "duration", "start_time", "end_time",
    "is_rescheduled", "reschedule_count", "reschedule_history", "created_by", "created_by_role",
    "bill_no", "manual_booking_id", "request_id", "is_completed",
];

const { isPaid } = P;

/** Can this actor reschedule this booking now? */
function rescheduleBlocker(actor, booking) {
    if (CLOSED.includes(booking.status)) return `A ${booking.status.toLowerCase()} appointment can't be rescheduled`;
    if (actor.role === "User") {
        // patients may only move bookings they have paid for (unpaid / free ones: ask the clinic)
        if (!isPaid(booking)) return "Only paid appointments can be rescheduled. Please complete the payment or contact the clinic.";
        const hoursLeft = moment(booking.start_at).diff(moment(), "minutes") / 60;
        if (hoursLeft < USER_RESCHEDULE_HOURS) return `Appointments can only be rescheduled at least ${USER_RESCHEDULE_HOURS} hours before the start time. Please contact the clinic.`;
    }
    return null;
}

/** Can this actor cancel this booking now? Patients: only while it is not paid. */
function cancelBlocker(actor, booking) {
    if (CLOSED.includes(booking.status)) return `This appointment is already ${booking.status.toLowerCase()}`;
    if (actor.role === "User") {
        if (isPaid(booking)) return "A paid appointment can't be cancelled. You can reschedule it, or contact the clinic.";
        if (moment(booking.start_at).isBefore(moment())) return "The time of this appointment has passed";
    }
    return null;
}

/**
 * Move a booking to a new date/time (and optionally another clinic / mode of the same doctor).
 * Doctor can't be changed by the patient; staff may change it.
 */
async function rescheduleAppointment(actor, booking, body) {
    const block = rescheduleBlocker(actor, booking);
    if (block) return err(block, 403);

    // patients may only move the date / time (slot). Status, payment, fee, doctor, service and mode stay as booked.
    if (actor.role === "User") {
        const sent = Object.keys(body || {}).filter((k) => USER_LOCKED_FIELDS.includes(k));
        if (sent.length) return err(`You can't change ${sent.join(", ")} when rescheduling. Only the date and slot can be changed.`, 403);
        if (body.mode && body.mode !== booking.mode) return err("The consultation mode can't be changed when rescheduling. Please contact the clinic.", 403);
    }

    let doctorId = S.idStr(booking.doctor);
    if (["Admin", "SubAdmin", "Clinic"].includes(actor.role) && S.isId(body.doctor_id)) doctorId = String(body.doctor_id);
    const doctor = actor.role === "Doctor" ? actor : await User.findOne({ _id: doctorId, role: "Doctor" }).select("clinic clinics").lean();
    if (!doctor) return err("Doctor not found", 404);
    if (actor.role === "Clinic" && !S.doctorClinicIds(doctor).includes(String(actor._id))) return err("Doctor does not belong to your clinic", 403);

    const mode = body.mode || booking.mode;
    if (!MODES.includes(mode)) return err(`Mode must be one of ${MODES.join(", ")}`);

    const t = await resolveTime({
        doctor, date: body.booking_date || body.date, slot_id: body.slot_id,
        start_time: body.start_time, end_time: body.end_time,
        duration: body.duration || booking.duration,
        clinic_id: actor.role === "Clinic" ? actor._id : body.clinic_id || (body.slot_id ? null : S.idStr(booking.clinic)),
        allowCustom: actor.role !== "User",
    });
    if (t.error) return t;

    const start_at = S.istDateTime(t.info.ymd, S.toHHmm(t.startMin));
    const end_at = S.istDateTime(t.info.ymd, S.toHHmm(t.endMin));
    if (start_at.getTime() === new Date(booking.start_at).getTime() && t.clinic === S.idStr(booking.clinic) && doctorId === S.idStr(booking.doctor) && mode === booking.mode) {
        return err("Choose a different time");
    }
    if (actor.role === "User" && moment(start_at).isBefore(moment())) return err("Choose a future time");

    const sameDoctor = doctorId === S.idStr(booking.doctor);
    const r = await S.reserve({
        doctor: doctor._id, clinic: t.clinic, date: t.info, startMin: t.startMin, endMin: t.endMin, slotId: t.slotId,
        excludeBookingId: sameDoctor ? booking._id : null, ignoreBlockId: sameDoctor ? booking.booked_slot : null,
    });
    if (r.error) return err(r.error, 409);

    const oldBlock = booking.booked_slot;
    const entry = {
        from_start: booking.start_at, from_end: booking.end_at, from_clinic: booking.clinic || null, from_mode: booking.mode,
        to_start: start_at, to_end: end_at, to_clinic: t.clinic || null, to_mode: mode,
        by: actor._id, by_role: actor.role, reason: body.reason ? String(body.reason).slice(0, 500) : null, at: new Date(),
    };
    const updated = await Booking.findOneAndUpdate(
        { _id: booking._id, booked_slot: oldBlock ?? null },
        {
            $set: {
                doctor: doctor._id, clinic: t.clinic, mode, booking_date: t.info.day, start_at, end_at,
                duration: t.endMin - t.startMin, booked_slot: r.block._id, is_rescheduled: true,
                // staff moving a paid-but-pending booking confirms it; a patient's reschedule never changes status
                ...(actor.role !== "User" && booking.status === "pending" && booking.payment_status !== "Pending" ? { status: "booked" } : {}),
            },
            $inc: { reschedule_count: 1 },
            $push: { reschedule_history: entry },
        },
        { new: true },
    );
    if (!updated) {
        await Slot.deleteOne({ _id: r.block._id });
        return err("This appointment was changed by someone else. Please reload and try again.", 409);
    }
    if (oldBlock) await Slot.deleteOne({ _id: oldBlock });
    return { booking: updated };
}

module.exports = { USER_LOCKED_FIELDS, isPaid, MODES, CLOSED, USER_RESCHEDULE_HOURS, createAppointment, rescheduleAppointment, rescheduleBlocker, cancelBlocker, resolvePatient };
