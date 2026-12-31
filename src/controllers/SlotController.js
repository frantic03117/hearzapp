const Slot = require("../models/Slot");
const moment = require("moment-timezone");
const User = require("../models/User");
const Booking = require("../models/Booking");
const S = require("../services/schedule");

const STAFF = ["Admin", "SubAdmin"];
const doctorOfClinicFilter = (clinicId) => ({ role: "Doctor", $or: [{ clinic: clinicId }, { clinics: clinicId }] });

/** Doctor + clinic the request may act on, or { error }. */
async function resolveDoctorClinic(user, { doctor, clinic_id }) {
    if (user.role === "Doctor") {
        const mine = S.doctorClinicIds(user);
        if (!mine.length) return { error: "Your profile is not linked to a clinic yet. Please contact the clinic or admin." };
        const clinic = clinic_id ? String(clinic_id) : mine.length === 1 ? mine[0] : null;
        if (!clinic) return { error: "Please choose the clinic" };
        if (!mine.includes(clinic)) return { error: "You are not linked to this clinic", status: 403 };
        return { doctor: user, clinic };
    }
    const clinic = user.role === "Clinic" ? String(user._id) : clinic_id ? String(clinic_id) : null;
    if (!S.isId(doctor)) return { error: "doctor is required" };
    const doc = await User.findOne({ _id: doctor, role: "Doctor" }).select("clinic clinics name").lean();
    if (!doc) return { error: "Doctor not found", status: 404 };
    const docClinics = S.doctorClinicIds(doc);
    const useClinic = clinic || (docClinics.length === 1 ? docClinics[0] : null);
    if (!useClinic) return { error: "clinic_id is required" };
    if (!docClinics.includes(useClinic)) return { error: "Doctor does not belong to this clinic", status: 403 };
    return { doctor: doc, clinic: useClinic };
}

/**
 * POST /slot  — create a doctor's schedule for a clinic on one or more weekdays (or a single date).
 * Replaces that doctor's existing schedule at that clinic for those days.
 * Rule: a doctor can't be at two clinics at the same time; overlapping days are refused.
 */
exports.create_slot = async (req, res) => {
    try {
        const me = req.user;
        if (!["Clinic", "Doctor", "Admin", "SubAdmin"].includes(me.role)) {
            return res.status(403).json({ success: 0, message: "Only clinic, doctor or admin can add slots" });
        }
        let { date, duration, gap, dayname, start_time, end_time, applyAllDoctors = false, applyAllClinicAllDoctors = false, clinic_id, doctor } = req.body;
        applyAllDoctors = applyAllDoctors === true || applyAllDoctors === "true";
        applyAllClinicAllDoctors = applyAllClinicAllDoctors === true || applyAllClinicAllDoctors === "true";
        if (me.role === "Clinic") clinic_id = me._id;
        if (applyAllClinicAllDoctors && !STAFF.includes(me.role)) return res.status(403).json({ success: 0, message: "Only admin can apply slots to all clinics" });
        if (applyAllDoctors && !["Admin", "SubAdmin", "Clinic"].includes(me.role)) return res.status(403).json({ success: 0, message: "Only admin or clinic can apply slots to all doctors" });

        const durationMins = parseInt(duration, 10), gapMins = parseInt(gap ?? 0, 10);
        if (!(durationMins >= 5 && durationMins <= 240) || !(gapMins >= 0 && gapMins <= 240)) {
            return res.json({ success: 0, message: "Duration must be 5-240 minutes and gap 0-240 minutes" });
        }
        const startMin = S.toMin(start_time), endMin = S.toMin(end_time);
        if (Number.isNaN(startMin) || Number.isNaN(endMin)) return res.json({ success: 0, message: "start_time and end_time are required (HH:mm)" });
        if (startMin >= endMin) return res.status(400).json({ success: 0, message: "start_time must be before end_time" });

        let slotDate = null, dayList;
        if (date) {
            const info = S.dayInfo(date);
            if (!info) return res.json({ success: 0, message: "Invalid date format." });
            slotDate = info.day; dayList = [info.weekday];
        } else {
            dayList = (Array.isArray(dayname) ? dayname : [dayname]).filter(Boolean);
            if (!dayList.length) return res.json({ success: 0, message: "Choose at least one day" });
            const bad = dayList.find((d) => !S.WEEKDAYS.includes(d));
            if (bad) return res.json({ success: 0, message: `Invalid dayname: ${bad}. Must be one of ${S.WEEKDAYS.join(", ")}` });
        }

        // [{ doctorId, clinicId }]
        let targets = [];
        if (applyAllDoctors) {
            if (!S.isId(clinic_id)) return res.json({ success: 0, message: "clinic_id is required when applyAllDoctors = true" });
            const docs = await User.find(doctorOfClinicFilter(clinic_id)).select("_id").lean();
            targets = docs.map((d) => ({ doctorId: d._id, clinicId: String(clinic_id) }));
        } else if (applyAllClinicAllDoctors) {
            const docs = await User.find({ role: "Doctor" }).select("clinic clinics").lean();
            targets = docs.map((d) => ({ doctorId: d._id, clinicId: S.doctorClinicIds(d)[0] })).filter((t) => t.clinicId);
        } else {
            const r = await resolveDoctorClinic(me, { doctor, clinic_id });
            if (r.error) return res.status(r.status || 400).json({ success: 0, message: r.error });
            targets = [{ doctorId: r.doctor._id, clinicId: r.clinic }];
        }
        if (!targets.length) return res.json({ success: 0, message: "Doctors not found" });

        // breaks, e.g. lunch 13:00-14:00: no slots are made inside them
        const br = S.parseBreaks(req.body.breaks, startMin, endMin);
        if (br.error) return res.json({ success: 0, message: br.error });

        // generate times once
        const times = S.buildTimes(startMin, endMin, durationMins, gapMins, br.breaks);
        if (!times.length) return res.json({ success: 0, message: "No valid slots generated." });

        const toSave = [], skipped = [];
        for (const t of targets) {
            for (const weekdayName of dayList) {
                const clash = await S.scheduleClash(t.doctorId, t.clinicId, weekdayName, startMin, endMin, slotDate);
                if (clash) {
                    if (targets.length === 1) return res.status(409).json({ success: 0, message: clash });
                    skipped.push({ doctor: t.doctorId, weekday: weekdayName, reason: clash });
                    continue;
                }
                await Slot.deleteMany({ doctor: t.doctorId, clinic: t.clinicId, weekdayName, date: slotDate, status: "available" });
                for (const [s, e] of times) {
                    toSave.push({ doctor: t.doctorId, clinic: t.clinicId, date: slotDate, weekdayName, start_time: S.toHHmm(s), end_time: S.toHHmm(e), status: "available" });
                }
            }
        }
        if (!toSave.length) return res.status(409).json({ success: 0, message: skipped[0]?.reason || "No slots saved", data: { skipped } });
        const saved = await Slot.insertMany(toSave);
        return res.status(201).json({
            success: 1,
            message: `Schedule saved (${saved.length} slots)${skipped.length ? `, ${skipped.length} day(s) skipped because of clashes` : ""}.`,
            total_slots: saved.length,
            data: { slots: saved, skipped },
        });
    } catch (err) {
        console.error("Error creating slots:", err);
        return res.status(500).json({ success: 0, message: "Server error" });
    }
};

/**
 * GET /slot/schedule?doctor=&clinic=  — weekly schedule summary per clinic and weekday.
 */
exports.get_schedule = async (req, res) => {
    try {
        const me = req.user;
        const filter = { status: "available", date: null };
        if (me.role === "Doctor") filter.doctor = me._id;
        else if (S.isId(req.query.doctor)) filter.doctor = req.query.doctor;
        else return res.json({ success: 0, message: "doctor is required" });
        if (me.role === "Clinic") filter.clinic = me._id;
        else if (S.isId(req.query.clinic)) filter.clinic = req.query.clinic;
        if (!["Doctor", "Clinic", "Admin", "SubAdmin"].includes(me.role)) return res.status(403).json({ success: 0, message: "Not allowed" });

        const slots = await Slot.find(filter).populate("clinic", "name").lean();
        slots.sort((a, b) => a.start_time.localeCompare(b.start_time));
        const map = new Map();
        for (const s of slots) {
            const key = `${S.idStr(s.clinic)}|${s.weekdayName}`;
            const m = map.get(key) || { clinic: s.clinic ? { _id: s.clinic._id, name: s.clinic.name } : null, weekday: s.weekdayName, slots: 0, from: s.start_time, to: s.end_time, duration: S.toMin(s.end_time) - S.toMin(s.start_time) };
            m.slots++;
            if (s.start_time < m.from) m.from = s.start_time;
            if (s.end_time > m.to) m.to = s.end_time;
            (m._list = m._list || []).push(s);
            map.set(key, m);
        }
        for (const m of map.values()) { m.breaks = S.breaksFromSlots(m._list); delete m._list; }
        const order = (d) => (S.WEEKDAYS.indexOf(d) + 6) % 7; // Monday first
        const data = [...map.values()].sort((a, b) => order(a.weekday) - order(b.weekday) || a.from.localeCompare(b.from));
        return res.json({ success: 1, message: "Schedule fetched", data });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Server error" });
    }
};

/** DELETE /slot/schedule  body { doctor?, clinic_id, dayname }  — remove a day from a clinic schedule. */
exports.delete_schedule = async (req, res) => {
    try {
        const { dayname } = req.body;
        if (!S.WEEKDAYS.includes(dayname)) return res.json({ success: 0, message: "dayname is required" });
        const r = await resolveDoctorClinic(req.user, req.body);
        if (r.error) return res.status(r.status || 400).json({ success: 0, message: r.error });
        const out = await Slot.deleteMany({ doctor: r.doctor._id, clinic: r.clinic, weekdayName: dayname, date: null, status: "available" });
        return res.json({ success: 1, message: `${dayname} removed from the schedule`, data: { deleted: out.deletedCount } });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Server error" });
    }
};

/**
 * GET /slot?date=YYYY-MM-DD&doctor=&clinic=  (also public /slot/find)
 * Slots for a date. A slot is "blocked" when the doctor is busy at that time anywhere
 * (any clinic, any mode) – booked online, booked in clinic, or blocked by the doctor.
 */
exports.get_slot = async (req, res) => {
    try {
        const { date, clinic, doctor } = req.query;
        const me = req.user || null;
        const info = S.dayInfo(date || moment().tz(S.TZ).format("YYYY-MM-DD"));
        if (!info) return res.json({ success: 0, data: null, message: "Invalid date format." });

        const filter = { status: "available", weekdayName: info.weekday, $or: [{ date: null }, { date: info.day }] };
        if (me && me.role === "Doctor") filter.doctor = me._id;
        else if (S.isId(doctor)) filter.doctor = doctor;
        if (me && me.role === "Clinic") filter.clinic = me._id;
        else if (S.isId(clinic)) filter.clinic = clinic;
        if (!filter.doctor && !filter.clinic) return res.json({ success: 0, data: [], message: "doctor or clinic is required" });

        let slots = await Slot.find(filter)
            .populate([{ path: "clinic", select: "name email mobile profile_image role address city" }, { path: "doctor", select: "name email mobile profile_image role clinic clinics" }])
            .lean();
        // ignore schedules at clinics the doctor has been removed from
        slots = slots.filter((s) => s.doctor && S.doctorClinicIds(s.doctor).includes(S.idStr(s.clinic)));
        // a date-specific schedule replaces the weekly one for that doctor+clinic
        const special = new Set(slots.filter((s) => s.date).map((s) => `${S.idStr(s.doctor)}|${S.idStr(s.clinic)}`));
        slots = slots.filter((s) => s.date || !special.has(`${S.idStr(s.doctor)}|${S.idStr(s.clinic)}`));

        const doctorIds = [...new Set(slots.map((s) => S.idStr(s.doctor)).concat(filter.doctor ? [String(filter.doctor)] : []))];
        const days = new Map();
        await Promise.all(doctorIds.map(async (d) => days.set(d, await S.getDoctorDay(d, info))));

        // single doctor on full leave: keep the old response shape
        if (filter.doctor) {
            const leave = days.get(String(filter.doctor))?.leave;
            if (leave && (leave.allDay || (filter.clinic && leave.clinics.has(String(filter.clinic))))) {
                return res.json({ isholiday: leave.entries[0] || true, data: [], success: 0, message: "Given date is marked as holiday" });
            }
        }

        const nowIst = moment().tz(S.TZ);
        const isStaff = me && me.role !== "User";
        const out = [];
        for (const slot of slots.sort((a, b) => a.start_time.localeCompare(b.start_time))) {
            const day = days.get(S.idStr(slot.doctor));
            if (day.leave.allDay || day.leave.clinics.has(S.idStr(slot.clinic))) continue;
            const s = S.toMin(slot.start_time), e = S.toMin(slot.end_time);
            const hit = day.busy.find((b) => S.overlaps(s, e, b.start, b.end));
            const startStr = `${info.ymd} ${slot.start_time}`;
            const isPast = moment.tz(startStr, "YYYY-MM-DD HH:mm", S.TZ).isBefore(nowIst);
            let booking = null;
            if (hit && isStaff && hit.bookingId) {
                booking = await Booking.findById(hit.bookingId).select("user mode status manual_booking_id start_at end_at clinic is_rescheduled reschedule_count")
                    .populate("user", "name mobile gender dob custom_request_id").populate("clinic", "name").lean();
            }
            out.push({
                ...slot,
                date: info.ymd,
                start_time: startStr,
                end_time: `${info.ymd} ${slot.end_time}`,
                status: hit ? "blocked" : "available",
                is_past: isPast,
                // why the slot isn't free (staff only gets details)
                blocked_reason: hit ? (hit.bookingId ? "booked" : "blocked") : null,
                blocked_at_other_clinic: hit ? hit.clinic !== S.idStr(slot.clinic) : false,
                booking,
                blocked_id: hit && hit.blockId && (isStaff || !hit.bookingId) ? hit.blockId : null,
            });
        }
        return res.json({ success: 1, message: "Available slots fetched successfully", data: out });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ success: 0, message: "Server error" });
    }
};

/**
 * GET /slot/next?doctor=<id,id>&days=14  — first free time of each doctor at each clinic (app: clinic list, calendar).
 * Clinics where the doctor has no timings, or nothing free in that period, are left out.
 */
exports.next_free = async (req, res) => {
    try {
        const doctors = [...new Set(String(req.query.doctor || "").split(","))].filter((d) => S.isId(d) && d.length === 24).slice(0, 50);
        if (!doctors.length) return res.status(400).json({ success: 0, message: "doctor is required", data: [] });
        const days = Math.min(Math.max(parseInt(req.query.days, 10) || 14, 1), 31);
        const found = await Promise.all(doctors.map((d) => S.nextFree(d, days)));
        return res.json({ success: 1, message: "Next free times", data: found.flat() });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Server error", data: [] });
    }
};

/** POST /slot/holiday  body { date, doctor?, clinic? } — no clinic = leave at every clinic. */
exports.mark_holiday = async (req, res) => {
    try {
        let { date, clinic, doctor } = req.body;
        const info = date ? S.dayInfo(date) : null;
        if (!info) return res.json({ success: 0, message: "date is required", data: null });
        const me = req.user;
        if (me.role === "Doctor") {
            doctor = me._id;
            if (clinic && !S.doctorClinicIds(me).includes(String(clinic))) return res.status(403).json({ success: 0, message: "You are not linked to this clinic" });
        } else if (me.role === "Clinic") {
            clinic = me._id;
            const own = await User.exists({ _id: doctor, ...doctorOfClinicFilter(me._id) });
            if (!own) return res.status(403).json({ success: 0, message: "Doctor does not belong to your clinic", data: null });
        } else if (!STAFF.includes(me.role)) {
            return res.status(403).json({ success: 0, message: "Not allowed", data: null });
        } else if (!S.isId(doctor)) {
            return res.json({ success: 0, message: "doctor is required" });
        }
        const key = { doctor, clinic: clinic || null, date: info.day, isHoliday: true, status: "blocked" };
        const resp = await Slot.findOneAndUpdate(key, { $set: { ...key, weekdayName: info.weekday } }, { upsert: true, new: true });

        const dayEnd = moment(info.day).add(1, "day").toDate();
        const affected = await Booking.countDocuments({
            doctor, start_at: { $gte: info.day, $lt: dayEnd }, status: { $nin: S.FREE_STATUSES },
            ...(clinic ? { clinic } : {}),
        });
        return res.json({
            success: 1,
            message: affected ? `Leave added. ${affected} appointment(s) on this date still need to be rescheduled or cancelled.` : "Leave added successfully",
            data: { ...resp.toObject(), affected_bookings: affected },
        });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
};

/**
 * POST /slot/block  body { date, slot } or { date, start_time, end_time, clinic_id?, doctor? }
 * Blocks the doctor's time for every clinic and mode.
 */
exports.block_slot = async (req, res) => {
    try {
        const me = req.user;
        const { slot, date, start_time, end_time } = req.body;
        const info = date ? S.dayInfo(date) : null;
        if (!info) return res.json({ success: 0, message: "date is required", data: null });

        let doctorId, clinicId, startMin, endMin, slotId = null;
        if (slot) {
            const q = { _id: slot, status: "available" };
            if (me.role === "Doctor") q.doctor = me._id;
            if (me.role === "Clinic") q.clinic = me._id;
            const t = S.isId(slot) ? await Slot.findOne(q).lean() : null;
            if (!t) return res.json({ success: 0, message: "No slot found" });
            if (t.weekdayName !== info.weekday) return res.json({ success: 0, message: `This slot is for ${t.weekdayName}` });
            doctorId = t.doctor; clinicId = t.clinic; slotId = t._id;
            startMin = S.toMin(t.start_time); endMin = S.toMin(t.end_time);
        } else {
            const r = await resolveDoctorClinic(me, req.body);
            if (r.error) return res.status(r.status || 400).json({ success: 0, message: r.error });
            doctorId = r.doctor._id; clinicId = r.clinic;
            startMin = S.toMin(start_time); endMin = S.toMin(end_time);
            if (Number.isNaN(startMin) || Number.isNaN(endMin) || startMin >= endMin) return res.json({ success: 0, message: "Valid start_time and end_time are required" });
        }
        const r = await S.reserve({ doctor: doctorId, clinic: clinicId, date: info, startMin, endMin, slotId });
        if (r.error) return res.status(409).json({ success: 0, message: r.error });
        return res.json({ success: 1, message: "Time blocked for all clinics and modes", data: r.block });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Server error" });
    }
};

/** POST /slot/un-block  body { blocked_id } — also removes a leave entry. */
exports.unblock_slot = async (req, res) => {
    try {
        const { blocked_id } = req.body;
        if (!S.isId(blocked_id)) return res.json({ success: 0, message: "blocked_id is required" });
        const own = { _id: blocked_id, status: "blocked" };
        if (req.user.role === "Doctor") own.doctor = req.user._id;
        else if (req.user.role === "Clinic") own.clinic = req.user._id;
        else if (!STAFF.includes(req.user.role)) return res.status(403).json({ success: 0, message: "Not allowed" });
        const blocked = await Slot.findOne(own);
        if (!blocked) return res.status(404).json({ success: 0, message: "Blocked slot not found" });
        const findBooking = await Booking.findOne({ booked_slot: blocked_id, status: { $nin: S.FREE_STATUSES } });
        if (findBooking) return res.status(409).json({ success: 0, message: "A booking exists for this slot. Cancel or reschedule it first." });
        await Slot.deleteOne({ _id: blocked_id });
        return res.json({ success: 1, message: blocked.isHoliday ? "Leave removed" : "Slot unblocked" });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Server error" });
    }
};
