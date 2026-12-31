/**
 * Doctor scheduling rules (shared by slot, booking and doctor-panel controllers).
 *
 *  - A doctor can work at several clinics (User.clinics). Their weekly schedule is per clinic,
 *    but the doctor has ONE timeline: the same time can never be offered at two clinics.
 *  - Anything that occupies the doctor's time blocks it for every clinic and every mode
 *    (Clinic / Online / Home): blocked slot entries, active bookings and leave days.
 */
const mongoose = require("mongoose");
const moment = require("moment-timezone");
const Slot = require("../models/Slot");
const Booking = require("../models/Booking");
const User = require("../models/User");

const TZ = "Asia/Kolkata";
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// bookings in these states no longer hold the doctor's time
const FREE_STATUSES = ["Cancelled", "cancelled", "No-Show"];

const isId = (v) => mongoose.Types.ObjectId.isValid(v);
const idStr = (v) => (v && v._id ? String(v._id) : v ? String(v) : "");

/** All clinic ids a doctor belongs to (new `clinics` list + legacy single `clinic`). */
function doctorClinicIds(doctor) {
    const ids = [...(doctor?.clinics || []), doctor?.clinic].filter(Boolean).map(idStr);
    return [...new Set(ids)];
}

/** "HH:mm" -> minutes since midnight */
function toMin(hhmm) {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ""));
    return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}
const toHHmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const overlaps = (a1, a2, b1, b2) => a1 < b2 && b1 < a2;

/** "YYYY-MM-DD" (IST) -> { day: Date (IST midnight as UTC), weekday, ymd } */
function dayInfo(date) {
    const m = moment.tz(date, ["YYYY-MM-DD", moment.ISO_8601], TZ);
    if (!m.isValid()) return null;
    const d = m.clone().startOf("day");
    return { day: d.clone().utc().toDate(), weekday: WEEKDAYS[d.day()], ymd: d.format("YYYY-MM-DD") };
}
/** IST date + "HH:mm" -> UTC Date */
const istDateTime = (ymd, hhmm) => moment.tz(`${ymd} ${hhmm}`, "YYYY-MM-DD HH:mm", TZ).utc().toDate();

/**
 * Everything that occupies a doctor on a date.
 * Returns { leave: { allDay, clinics:Set, entries }, busy: [{ start, end, clinic, kind, blockId, bookingId }] }
 */
async function getDoctorDay(doctorId, date, { excludeBookingId } = {}) {
    const info = typeof date === "string" ? dayInfo(date) : date;
    const dayStart = info.day;
    const dayEnd = moment(dayStart).add(1, "day").toDate();

    const [blocks, bookings] = await Promise.all([
        Slot.find({ doctor: doctorId, date: dayStart, status: "blocked" }).lean(),
        Booking.find({
            doctor: doctorId,
            start_at: { $gte: dayStart, $lt: dayEnd },
            status: { $nin: FREE_STATUSES },
            payment_status: { $ne: "Failed" },
        }).select("start_at end_at clinic booked_slot status mode").lean(),
    ]);

    // blocks whose booking was cancelled / payment failed no longer hold time (and are cleaned up)
    const linkedIds = blocks.filter((b) => !b.isHoliday).map((b) => b._id);
    if (linkedIds.length) {
        const dead = await Booking.find({
            booked_slot: { $in: linkedIds },
            $or: [{ status: { $in: FREE_STATUSES } }, { payment_status: "Failed" }],
        }).distinct("booked_slot");
        if (dead.length) {
            const deadSet = new Set(dead.map(idStr));
            const live = await Booking.find({ booked_slot: { $in: dead }, status: { $nin: FREE_STATUSES }, payment_status: { $ne: "Failed" } }).distinct("booked_slot");
            const liveSet = new Set(live.map(idStr));
            for (let i = blocks.length - 1; i >= 0; i--) {
                const id = idStr(blocks[i]._id);
                if (deadSet.has(id) && !liveSet.has(id)) blocks.splice(i, 1);
            }
        }
    }

    const leave = { allDay: false, clinics: new Set(), entries: [] };
    const busy = [];
    let excludedBlock = null;
    if (excludeBookingId) {
        const b = bookings.find((x) => idStr(x._id) === idStr(excludeBookingId));
        excludedBlock = b?.booked_slot ? idStr(b.booked_slot) : null;
    }

    for (const b of blocks) {
        if (b.isHoliday) {
            leave.entries.push(b);
            if (!b.clinic) leave.allDay = true;
            else leave.clinics.add(idStr(b.clinic));
            continue;
        }
        if (excludedBlock && idStr(b._id) === excludedBlock) continue;
        const s = toMin(b.start_time), e = toMin(b.end_time);
        if (Number.isNaN(s) || Number.isNaN(e)) continue;
        busy.push({ start: s, end: e, clinic: idStr(b.clinic), kind: "block", blockId: idStr(b._id), bookingId: null });
    }
    for (const bk of bookings) {
        if (excludeBookingId && idStr(bk._id) === idStr(excludeBookingId)) continue;
        // a booking whose block entry is already listed is the same interval – link it instead of duplicating
        const linked = busy.find((x) => x.blockId && x.blockId === idStr(bk.booked_slot));
        if (linked) { linked.bookingId = idStr(bk._id); continue; }
        const s = moment(bk.start_at).tz(TZ), e = moment(bk.end_at).tz(TZ);
        busy.push({ start: s.hours() * 60 + s.minutes(), end: e.hours() * 60 + e.minutes(), clinic: idStr(bk.clinic), kind: "booking", blockId: null, bookingId: idStr(bk._id) });
    }
    return { info, leave, busy };
}

/** Why a doctor can't take [startMin, endMin) on a date at a clinic, or null when free. */
async function whyBusy(doctorId, date, startMin, endMin, clinicId, opts = {}) {
    const { info, leave, busy } = await getDoctorDay(doctorId, date, opts);
    if (leave.allDay) return "The doctor is on leave on this date";
    if (clinicId && leave.clinics.has(idStr(clinicId))) return "The doctor is on leave at this clinic on this date";
    const clash = busy.find((b) => overlaps(startMin, endMin, b.start, b.end));
    if (clash) return `This time is already taken (${toHHmm(clash.start)}–${toHHmm(clash.end)})`;
    if (moment.tz(`${info.ymd} ${toHHmm(startMin)}`, "YYYY-MM-DD HH:mm", TZ).isBefore(moment())) return "This time has already passed";
    return null;
}

/**
 * Reserve [startMin, endMin) for a doctor on a date (creates the "blocked" entry).
 * `ignoreBlockId` = the booking's current block during a reschedule (released by the caller afterwards).
 * Re-checks after writing so two simultaneous requests can't both win (earliest entry wins).
 */
async function reserve({ doctor, clinic, date, startMin, endMin, slotId = null, excludeBookingId = null, ignoreBlockId = null }) {
    const reason = await whyBusy(doctor, date, startMin, endMin, clinic, { excludeBookingId });
    if (reason) return { error: reason };
    const info = typeof date === "string" ? dayInfo(date) : date;
    const block = await Slot.create({
        doctor, clinic: clinic || null, date: info.day, weekdayName: info.weekday,
        start_time: toHHmm(startMin), end_time: toHHmm(endMin), status: "blocked",
        slot_id: slotId, isHoliday: false,
    });
    const rivals = await Slot.find({
        doctor, date: info.day, status: "blocked", isHoliday: false,
        _id: { $nin: [block._id, ...(ignoreBlockId ? [ignoreBlockId] : [])] },
    }).lean();
    const lost = rivals.some((r) => overlaps(startMin, endMin, toMin(r.start_time), toMin(r.end_time)) && String(r._id) < String(block._id));
    if (lost) {
        await Slot.deleteOne({ _id: block._id });
        return { error: "This time was just booked by someone else. Please pick another time." };
    }
    return { block, info };
}

/** Weekly template slot -> minutes (validates it belongs to the doctor). */
async function templateSlot(slotId, doctorId) {
    if (!isId(slotId)) return null;
    const s = await Slot.findOne({ _id: slotId, doctor: doctorId, status: "available" }).lean();
    if (!s) return null;
    return { slot: s, startMin: toMin(s.start_time), endMin: toMin(s.end_time) };
}

/**
 * Rule: one doctor cannot be scheduled at two clinics at the same time on the same weekday.
 * Returns a message describing the clash or null.
 */
async function scheduleClash(doctorId, clinicId, weekday, startMin, endMin, date = null) {
    const others = await Slot.find({
        doctor: doctorId, weekdayName: weekday, status: "available", clinic: { $ne: clinicId }, date: date || null,
    }).populate("clinic", "name").lean();
    const hit = others.filter((s) => overlaps(startMin, endMin, toMin(s.start_time), toMin(s.end_time)));
    if (!hit.length) return null;
    const from = Math.min(...hit.map((s) => toMin(s.start_time)));
    const to = Math.max(...hit.map((s) => toMin(s.end_time)));
    return `On ${weekday} the doctor already works at ${hit[0].clinic?.name || "another clinic"} from ${toHHmm(from)} to ${toHHmm(to)}. A doctor can't be at two clinics at the same time.`;
}

/**
 * Breaks inside a day's timings, e.g. [{ start: "12:00", end: "13:00" }] (array or JSON string).
 * -> { breaks: [[startMin, endMin]] } sorted, or { error }
 */
function parseBreaks(raw, startMin, endMin) {
    let list = raw;
    if (list === undefined || list === null || list === "") return { breaks: [] };
    if (typeof list === "string") { try { list = JSON.parse(list); } catch (_) { return { error: "breaks must be a list" }; } }
    if (!Array.isArray(list)) return { error: "breaks must be a list" };
    if (list.length > 10) return { error: "At most 10 breaks per day" };
    const out = [];
    for (const b of list) {
        const s = toMin(b?.start ?? b?.start_time), e = toMin(b?.end ?? b?.end_time);
        if (Number.isNaN(s) || Number.isNaN(e) || s >= e) return { error: "Each break needs a start time before its end time" };
        if (s < startMin || e > endMin) return { error: `Break ${toHHmm(s)}–${toHHmm(e)} must be inside ${toHHmm(startMin)}–${toHHmm(endMin)}` };
        out.push([s, e]);
    }
    out.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < out.length; i++) {
        if (out[i][0] < out[i - 1][1]) return { error: `Breaks ${toHHmm(out[i - 1][0])}–${toHHmm(out[i - 1][1])} and ${toHHmm(out[i][0])}–${toHHmm(out[i][1])} overlap` };
    }
    return { breaks: out };
}

/**
 * Slot times for one day: consecutive slots of `duration` with `gap` between them,
 * skipping every break. After a break the next slot starts exactly when the break ends.
 */
function buildTimes(startMin, endMin, duration, gap, breaks = []) {
    const times = [];
    let s = startMin;
    while (s + duration <= endMin) {
        const hit = breaks.find(([bs, be]) => overlaps(s, s + duration, bs, be));
        if (hit) { s = hit[1]; continue; }
        times.push([s, s + duration]);
        s += duration + gap;
    }
    return times;
}

/** Breaks seen in saved slots: gaps longer than the usual gap between patients. */
function breaksFromSlots(sorted) {
    const gaps = [];
    for (let i = 1; i < sorted.length; i++) gaps.push([toMin(sorted[i - 1].end_time), toMin(sorted[i].start_time)]);
    if (!gaps.length) return [];
    const count = new Map();
    for (const [a, b] of gaps) count.set(b - a, (count.get(b - a) || 0) + 1);
    // the most common gap is the normal gap between patients (ties -> the smaller one)
    const usual = [...count.entries()].sort((x, y) => y[1] - x[1] || x[0] - y[0])[0][0];
    return gaps.filter(([a, b]) => b - a > usual).map(([a, b]) => ({ from: toHHmm(a), to: toHHmm(b) }));
}

/** First free time of a doctor at each clinic within `days` days from today. Same rules as GET /slot. */
async function nextFree(doctorId, days) {
    const doctor = await User.findOne({ _id: doctorId, role: "Doctor", is_verified: true, is_deleted: { $ne: true } }).select("clinic clinics").lean();
    const clinics = doctorClinicIds(doctor);
    if (!clinics.length) return [];
    const today = dayInfo(moment().tz(TZ).format("YYYY-MM-DD"));
    const timings = await Slot.find({ doctor: doctorId, clinic: { $in: clinics }, status: "available", $or: [{ date: null }, { date: { $gte: today.day } }] })
        .select("clinic weekdayName date start_time end_time").sort({ start_time: 1 }).lean();
    const open = new Set(timings.map((t) => idStr(t.clinic)));
    const found = [];
    for (let i = 0; i < days && open.size; i++) {
        const info = dayInfo(moment.tz(today.ymd, TZ).add(i, "days").format("YYYY-MM-DD"));
        const ofDay = timings.filter((t) => t.weekdayName === info.weekday && (!t.date || t.date.getTime() === info.day.getTime()));
        if (!ofDay.some((t) => open.has(idStr(t.clinic)))) continue;
        const { leave, busy } = await getDoctorDay(doctorId, info);
        if (leave.allDay) continue;
        for (const clinic of [...open]) {
            if (leave.clinics.has(clinic)) continue;
            let list = ofDay.filter((t) => idStr(t.clinic) === clinic);
            if (list.some((t) => t.date)) list = list.filter((t) => t.date); // a special day replaces the weekly timings
            const free = list.find((t) => {
                const s = toMin(t.start_time), e = toMin(t.end_time);
                return !busy.some((b) => overlaps(s, e, b.start, b.end)) && moment.tz(`${info.ymd} ${t.start_time}`, "YYYY-MM-DD HH:mm", TZ).isAfter(moment());
            });
            if (!free) continue;
            open.delete(clinic);
            found.push({ doctor: String(doctorId), clinic, date: info.ymd, start_time: `${info.ymd} ${free.start_time}`, end_time: `${info.ymd} ${free.end_time}` });
        }
    }
    return found;
}

module.exports = {
    nextFree,
    parseBreaks, buildTimes, breaksFromSlots,
    TZ, WEEKDAYS, FREE_STATUSES, isId, idStr, doctorClinicIds, toMin, toHHmm, overlaps, dayInfo, istDateTime,
    getDoctorDay, whyBusy, reserve, templateSlot, scheduleClash,
};
