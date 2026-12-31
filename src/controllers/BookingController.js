const Booking = require("../models/Booking");
const Slot = require("../models/Slot");
const moment = require("moment-timezone");
const User = require("../models/User");
const mongoose = require('mongoose');
const { createAppointment, rescheduleAppointment, rescheduleBlocker, cancelBlocker, USER_RESCHEDULE_HOURS, CLOSED } = require("../services/appointments");
const Payment = require("../models/Payment");
const P = require("../services/payments");

/**
 * POST /booking  (app user). Books a doctor's slot at a clinic, online or in clinic.
 * The time is blocked on the doctor's whole timeline (every clinic and mode).
 * request_key: a random text per booking. Sending the same request again returns the same booking.
 */
exports.create_booking = async (req, res) => {
    try {
        if (req.user.role !== "User") {
            return res.status(403).json({ success: 0, message: "Use the doctor or admin panel to create appointments for patients" });
        }
        const { clinic_id, doctor_id, slot_id, booking_date, service } = req.body;
        if (!service) return res.json({ success: 0, message: "Service is required", data: [] });
        if (![clinic_id, doctor_id, slot_id].every(v => mongoose.Types.ObjectId.isValid(v))) {
            return res.status(400).json({ success: 0, message: "Invalid clinic, doctor or slot", data: [] });
        }
        const key = req.body.request_key ? String(req.body.request_key).slice(0, 80) : null;
        const earlier = () => (key ? Booking.findOne({ user: req.user._id, request_key: key }) : null);
        const repeated = await earlier();
        if (repeated) return res.json({ success: 1, message: "Booking successful", data: repeated });
        let out;
        try {
            out = await createAppointment(req.user, req.body, { paid: true });
        } catch (err) {
            if (err.code !== 11000 || !key) throw err;
            out = { error: "This booking is being made. Please try again.", status: 409 };
        }
        if (out.error && key) {
            // the same request twice at the same moment: the first one may have the time
            for (let i = 0; i < 5; i++) {
                const first = await earlier();
                if (first) return res.json({ success: 1, message: "Booking successful", data: first });
                if (out.status !== 409) break;
                await new Promise((r) => setTimeout(r, 150));
            }
        }
        if (out.error) return res.status(out.status || 400).json({ success: 0, message: out.error, data: [] });
        return res.json({ success: 1, message: "Booking successful", data: out.booking });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: [] });
    }
};
/** POST /booking/manual (staff) — appointment without payment, with a slot or a custom time. */
exports.create_manual_booking = async (req, res) => {
    try {
        const out = await createAppointment(req.user, req.body, { paid: false });
        if (out.error) return res.status(out.status || 400).json({ success: 0, message: out.error, data: null });
        const data = await Booking.findById(out.booking._id).populate([
            { path: "user", select: "custom_request_id name mobile" }, { path: "doctor", select: "name" }, { path: "clinic", select: "name" },
            { path: "service", select: "title slug type media_value file short_description" },
        ]).lean();
        return res.json({ success: 1, message: "Appointment created", data });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
};
exports.get_booking = async (req, res) => {
    try {
        // await Booking.deleteMany({});
        const userId = req.user._id;
        const role = req.user.role;
        const { id, filters, date } = req.query;
        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const perPage = Math.min(Math.max(parseInt(req.query.perPage, 10) || 10, 1), 100);
        let fdata = {}
        if (id) {
            if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ success: 0, message: "Invalid id", data: [] });
            fdata['_id'] = id;
        }
        if (date) {
            fdata["booking_date"] = moment.tz(date, "Asia/Kolkata").startOf("day").utc().toDate();
        }
        if (filters) {
            // SECURITY: only allow plain equality filters on known fields (no $where / operators)
            let parsed = {};
            try { parsed = JSON.parse(filters); } catch (_) { parsed = {}; }
            const ALLOWED = ['status', 'payment_status', 'mode', 'user', 'doctor', 'clinic', 'service', 'manual_booking_id', 'bill_no', 'is_rescheduled', 'created_by_role'];
            const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 100);
            for (const k of ALLOWED) {
                const v = parsed?.[k];
                if (v === undefined || v === null || v === '') continue;
                if (typeof v !== 'object') fdata[k] = String(v);
                // admin panel sends { $regex, $options } -> rebuild a safe, escaped, case-insensitive regex
                else if (typeof v.$regex === 'string') fdata[k] = { $regex: esc(v.$regex), $options: 'i' };
            }
            for (const k of ['start_at', 'booking_date', 'createdAt']) {
                const v = parsed?.[k];
                if (v && typeof v === 'object') {
                    const range = {};
                    if (v.$gte && !isNaN(new Date(v.$gte))) range.$gte = new Date(v.$gte);
                    if (v.$lte && !isNaN(new Date(v.$lte))) range.$lte = new Date(v.$lte);
                    if (Object.keys(range).length) fdata[k] = range;
                }
            }
        }
        // Row-level access: these always win over any filter supplied by the client
        if (role == "User") {
            fdata['user'] = userId
        }
        if (role == "Clinic") {
            fdata['clinic'] = userId
        }
        if (role == "Doctor") {
            fdata['doctor'] = userId
        }
        // tabs of the app
        const { when } = req.query;
        if (["upcoming", "past", "cancelled"].includes(when)) {
            const cancelled = ["Cancelled", "cancelled"], over = ["Completed", "No-Show"];
            fdata.$and = [
                when === "cancelled" ? { status: { $in: cancelled } }
                    : when === "upcoming" ? { status: { $nin: [...cancelled, ...over] }, end_at: { $gte: new Date() } }
                        : { status: { $nin: cancelled }, $or: [{ status: { $in: over } }, { end_at: { $lt: new Date() } }] },
            ];
        }
        const totalDocs = await Booking.countDocuments(fdata);
        const totalPages = Math.ceil(totalDocs / perPage);
        const skip = (page - 1) * perPage;
        let bookings = await Booking.find(fdata).populate([{
            path: 'clinic',
            select: 'custom_request_id name mobile  address role profile_image'
        },
        {
            path: "user",
            select: 'custom_request_id name mobile gender dob address role profile_image'
        },
        {
            path: "doctor",
            select: 'custom_request_id name mobile gender dob address role profile_image'
        },
        { path: "reschedule_history.by", select: "name role" },
        { path: "reschedule_history.from_clinic", select: "name" },
        { path: "reschedule_history.to_clinic", select: "name" },
        // the booked service (a Setting, e.g. "Hearing test", "ENT consultation")
        { path: "service", select: "title slug type media_value file short_description" },
        ]).select("-payment_gateway_request -payment_gateway_response -request_key").sort(when === "upcoming" ? { start_at: 1 } : when ? { start_at: -1 } : { booking_date: -1 }).skip(skip).limit(perPage).lean();
        bookings = bookings.map(booking => ({
            ...booking,
            start_at: moment.utc(booking.start_at).tz("Asia/Kolkata").format("YYYY-MM-DD HH:mm:ss"),
            end_at: moment.utc(booking.end_at).tz("Asia/Kolkata").format("YYYY-MM-DD HH:mm:ss"),
            booking_date: moment.utc(booking.booking_date).tz("Asia/Kolkata").format("YYYY-MM-DD"),
            can_reschedule: !rescheduleBlocker(req.user, booking),
            reschedule_info: rescheduleBlocker(req.user, booking),
            can_cancel: !cancelBlocker(req.user, booking),
            cancel_info: cancelBlocker(req.user, booking),
            // "app": reserved until pay_before, or an open booking from before online payment
            can_pay: role === "User" && P.enabled() && booking.fee !== 0 && !P.payBlocker(booking),
            reschedule_until: role === "User" && booking.start_at
                ? moment.utc(booking.start_at).subtract(USER_RESCHEDULE_HOURS, "hours").tz("Asia/Kolkata").format("YYYY-MM-DD HH:mm:ss")
                : null,
        }));
        const pagination = { perPage, page, totalPages, totalDocs };
        return res.json({ success: 1, message: "List of bookings", data: bookings, pagination });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: [] })
    }
}
exports.cancel_booking = async (req, res) => {
    try {
        const { booking_id } = req.body;
        if (!mongoose.Types.ObjectId.isValid(booking_id)) return res.status(400).json({ success: 0, message: "Invalid booking id" });
        const fdata = { _id: booking_id };
        if (req.user.role == "User") fdata['user'] = req.user._id;
        if (req.user.role == "Doctor") fdata['doctor'] = req.user._id;
        if (req.user.role == "Clinic") fdata['clinic'] = req.user._id;
        const bookingdata = await Booking.findOne(fdata);
        if (!bookingdata) return res.json({ success: 0, message: "Invalid booking id" });
        const blocked = cancelBlocker(req.user, bookingdata);
        if (blocked) return res.status(CLOSED.includes(bookingdata.status) ? 200 : 403).json({ success: 0, message: blocked });
        if (req.user.role === "User") {
            // the money may be on its way: ask Razorpay before the time is given away
            const open = await Payment.findOne({ booking: bookingdata._id, active: true, status: "created" });
            if (open) await P.check(open).catch((e) => console.error("Payment check failed:", e?.error?.description || e.message));
            const cancelled = await P.release(bookingdata._id, { role: "User", why: "Cancelled by the patient" });
            if (!cancelled) return res.status(403).json({ success: 0, message: "Your payment has arrived, so this appointment can't be cancelled" });
        } else {
            const cancelled = await Booking.findOneAndUpdate(
                { _id: booking_id, status: { $nin: CLOSED } },
                { $set: { status: "Cancelled", booked_slot: null, pay_before: null, cancelled_at: new Date(), cancelled_by_role: req.user.role, cancel_reason: req.body.reason ? String(req.body.reason).slice(0, 500) : null } },
            );
            if (!cancelled) return res.json({ success: 0, message: "This appointment was changed by someone else. Please reload." });
            if (cancelled.booked_slot) await Slot.deleteOne({ _id: cancelled.booked_slot });
            await P.bookingCancelled(cancelled);
        }
        return res.json({ success: 1, message: "Booking cancelled", data: [] });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error" });
    }
}
/**
 * PUT /booking/update  body { booking_id, booking_date, slot_id | start_time+end_time, clinic_id?, mode?, reason? }
 * Patients may reschedule only until 24 hours before the appointment. Every move is recorded.
 */
exports.update_booking = async (req, res) => {
    try {
        const { booking_id } = req.body;
        if (!mongoose.Types.ObjectId.isValid(booking_id)) {
            return res.status(400).json({ success: 0, message: "Invalid booking id" });
        }
        const fdata = { _id: booking_id };
        if (req.user.role == "User") fdata['user'] = req.user._id;
        else if (req.user.role == "Doctor") fdata['doctor'] = req.user._id;
        else if (req.user.role == "Clinic") fdata['clinic'] = req.user._id;
        else if (!["Admin", "SubAdmin"].includes(req.user.role)) return res.status(403).json({ success: 0, message: "Not allowed" });
        const findbooking = await Booking.findOne(fdata);
        if (!findbooking) return res.status(404).json({ success: 0, message: "Invalid booking id" });

        const out = await rescheduleAppointment(req.user, findbooking, req.body);
        if (out.error) return res.status(out.status || 400).json({ success: 0, message: out.error, data: [] });
        const data = await Booking.findById(out.booking._id).populate(['booked_slot', { path: "service", select: "title slug type media_value file short_description" }]).lean();
        return res.json({ success: 1, message: "Appointment rescheduled", data });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error" });
    }
}
/** GET /booking/update-payment-status/:orderId — older apps. Only looks at the payment, never changes the time. */
exports.update_payment_status = async (req, res) => {
    try {
        const staff = ["Admin", "SubAdmin", "Employee"].includes(req.user.role);
        const payment = await Payment.findOne({ order_id: req.params.orderId, ...(staff ? {} : { user: req.user._id }) });
        if (!payment) return res.status(404).json({ success: 0, message: "Not found" });
        await P.check(payment, 5);
        const [now, data] = await Promise.all([Payment.findById(payment._id), Booking.findById(payment.booking)]);
        return res.json({ success: 1, message: `Your payment was ${now.status}`, data });
    } catch (err) {
        console.error(err);
        return res.status(502).json({ success: 0, message: "The payment could not be checked. Please try again." });
    }
}
exports.mark_booking_completed = async (req, res) => {
    try {
        const { booking_id } = req.body;
        const bdata = {
            "status": "Completed",
            "is_completed": "Completed"
        }
        const new_booking = await Booking.findOneAndUpdate({ _id: booking_id }, { $set: bdata }, { new: true });
        return res.json({ success: 1, message: "Booking updated successfully", data: new_booking })
    } catch (error) {
        return res.json({ success: 0, message: error.message })
    }
}


