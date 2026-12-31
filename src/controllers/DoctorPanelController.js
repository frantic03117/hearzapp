/**
 * ENT Doctor Panel API  ->  /api/v1/doctor-panel/*
 * Every endpoint is scoped to the logged-in doctor (req.user, role "Doctor").
 * Response shape: { success: 1|0, message, data, pagination? }
 */
const mongoose = require("mongoose");
const moment = require("moment-timezone");
const XLSX = require("xlsx");
const User = require("../models/User");
const Booking = require("../models/Booking");
const Slot = require("../models/Slot");
const MedicalTest = require("../models/MedicalTest");
const Prescription = require("../models/Prescription");
const PrescriptionCategory = require("../models/PrescriptionCategory");
const UserOfflinePrescription = require("../models/UserOfflinePrescription");
const { verifyPassword } = require("../utils/password");
const { createAppointment, rescheduleAppointment } = require("../services/appointments");
const { bookingCancelled } = require("../services/payments");
const { hhieForSessions } = require("../services/testReport");
const { doctorClinicIds } = require("../services/schedule");
const { ok, fail, serverError, getPaging, buildPagination, escapeRegex } = require("../utils/response");

const TZ = "Asia/Kolkata";
const isId = (v) => mongoose.Types.ObjectId.isValid(v);
const PATIENT_FIELDS = "custom_request_id name email mobile gender dob address profession profile_image createdAt";
const fmt = (d, f = "DD-MM-YYYY hh:mm A") => (d ? moment(d).tz(TZ).format(f) : "");
const ageOf = (dob) => (dob ? moment().diff(moment(dob), "years") : null);

// Statuses a doctor is allowed to set on his own appointment
const DOCTOR_STATUSES = ["booked", "Completed", "Cancelled", "No-Show"];

function sendXlsx(res, rows, sheetName, fileName) {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: "No records" }]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}-${moment().tz(TZ).format("YYYYMMDD-HHmm")}.xlsx"`);
    return res.send(buf);
}

async function myPatientIds(doctorId) {
    return Booking.distinct("user", { doctor: doctorId });
}

/* ------------------------------------------------------------------ DASHBOARD */
exports.dashboard = async (req, res) => {
    try {
        const doctor = req.user._id;
        const todayStart = moment().tz(TZ).startOf("day").toDate();
        const todayEnd = moment().tz(TZ).endOf("day").toDate();
        const monthStart = moment().tz(TZ).startOf("month").toDate();
        const active = { doctor, status: { $nin: ["Cancelled"] } };

        const [today, upcoming, completed, cancelled, thisMonth, patientIds, recent, byMode, last7] = await Promise.all([
            Booking.countDocuments({ ...active, start_at: { $gte: todayStart, $lte: todayEnd } }),
            Booking.countDocuments({ ...active, status: { $nin: ["Cancelled", "Completed", "No-Show"] }, start_at: { $gt: new Date() } }),
            Booking.countDocuments({ doctor, status: "Completed" }),
            Booking.countDocuments({ doctor, status: "Cancelled" }),
            Booking.countDocuments({ ...active, start_at: { $gte: monthStart } }),
            myPatientIds(doctor),
            Booking.find({ ...active, start_at: { $gte: todayStart } })
                .populate("user", PATIENT_FIELDS).populate("service", "title")
                .sort({ start_at: 1 }).limit(8).lean(),
            Booking.aggregate([{ $match: { doctor: new mongoose.Types.ObjectId(doctor) } }, { $group: { _id: "$mode", count: { $sum: 1 } } }]),
            Booking.aggregate([
                { $match: { doctor: new mongoose.Types.ObjectId(doctor), start_at: { $gte: moment().tz(TZ).subtract(6, "days").startOf("day").toDate() } } },
                { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$start_at", timezone: TZ } }, count: { $sum: 1 } } },
            ]),
        ]);
        const hearingTests = await MedicalTest.countDocuments({ user: { $in: patientIds } });

        const trend = [];
        for (let i = 6; i >= 0; i--) {
            const day = moment().tz(TZ).subtract(i, "days").format("YYYY-MM-DD");
            trend.push({ date: day, count: last7.find((d) => d._id === day)?.count || 0 });
        }

        return ok(res, {
            stats: {
                today_appointments: today,
                upcoming_appointments: upcoming,
                completed_appointments: completed,
                cancelled_appointments: cancelled,
                this_month_appointments: thisMonth,
                total_patients: patientIds.length,
                hearing_tests: hearingTests,
            },
            by_mode: byMode.map((m) => ({ mode: m._id || "Clinic", count: m.count })),
            trend,
            upcoming: recent,
        }, "Dashboard");
    } catch (err) {
        return serverError(res, err);
    }
};

/* ------------------------------------------------------------------ APPOINTMENTS */
function appointmentFilter(req) {
    const { status, payment_status, mode, from, to, keyword, patient } = req.query;
    const f = { doctor: req.user._id };
    if (status) f.status = { $regex: `^${escapeRegex(status)}$`, $options: "i" };
    if (payment_status) f.payment_status = { $regex: `^${escapeRegex(payment_status)}$`, $options: "i" };
    if (mode && ["Home", "Clinic", "Online"].includes(mode)) f.mode = mode;
    if (patient && isId(patient)) f.user = patient;
    if (req.query.clinic && isId(req.query.clinic)) f.clinic = req.query.clinic;
    if (req.query.rescheduled === "1") f.is_rescheduled = true;
    if (from || to) {
        f.start_at = {};
        if (from && moment(from, "YYYY-MM-DD", true).isValid()) f.start_at.$gte = moment.tz(from, TZ).startOf("day").toDate();
        if (to && moment(to, "YYYY-MM-DD", true).isValid()) f.start_at.$lte = moment.tz(to, TZ).endOf("day").toDate();
        if (!Object.keys(f.start_at).length) delete f.start_at;
    }
    return { f, keyword };
}

async function applyKeyword(f, keyword) {
    if (!keyword) return f;
    const kw = escapeRegex(keyword);
    const users = await User.find({
        _id: { $in: await myPatientIds(f.doctor) },
        $or: [{ name: { $regex: kw, $options: "i" } }, { mobile: { $regex: kw, $options: "i" } }, { custom_request_id: { $regex: kw, $options: "i" } }],
    }).distinct("_id");
    f.$or = [{ user: { $in: users } }, { manual_booking_id: { $regex: kw, $options: "i" } }, { bill_no: { $regex: kw, $options: "i" } }];
    return f;
}

const APPOINTMENT_POPULATE = [
    { path: "user", select: PATIENT_FIELDS },
    { path: "clinic", select: "name mobile address profile_image" },
    { path: "service", select: "title" },
    { path: "reschedule_history.by", select: "name role" },
    { path: "reschedule_history.from_clinic", select: "name" },
    { path: "reschedule_history.to_clinic", select: "name" },
];

exports.appointments = async (req, res) => {
    try {
        const { page, perPage, skip } = getPaging(req.query);
        const { f, keyword } = appointmentFilter(req);
        await applyKeyword(f, keyword);
        const sort = req.query.sort === "asc" ? 1 : -1;
        const [totalDocs, rows] = await Promise.all([
            Booking.countDocuments(f),
            Booking.find(f).select("-payment_gateway_request -payment_gateway_response")
                .populate(APPOINTMENT_POPULATE).sort({ start_at: sort }).skip(skip).limit(perPage).lean(),
        ]);
        return ok(res, rows, "List of appointments", { pagination: buildPagination(page, perPage, totalDocs) });
    } catch (err) {
        return serverError(res, err);
    }
};

exports.exportAppointments = async (req, res) => {
    try {
        const { f, keyword } = appointmentFilter(req);
        await applyKeyword(f, keyword);
        const rows = await Booking.find(f).populate(APPOINTMENT_POPULATE).sort({ start_at: -1 }).limit(10000).lean();
        return sendXlsx(res, rows.map((b, i) => ({
            "S.No": i + 1,
            "Booking ID": b.manual_booking_id || "",
            "Bill No": b.bill_no || "",
            "Patient ID": b.user?.custom_request_id || "",
            "Patient Name": b.user?.name || "",
            "Mobile": b.user?.mobile || "",
            "Gender": b.user?.gender || "",
            "Age": ageOf(b.user?.dob) ?? "",
            "Service": b.service?.title || "",
            "Mode": b.mode || "",
            "Clinic": b.clinic?.name || "",
            "Date": fmt(b.start_at, "DD-MM-YYYY"),
            "Time": `${fmt(b.start_at, "hh:mm A")} - ${fmt(b.end_at, "hh:mm A")}`,
            "Status": b.status || "",
            "Payment": b.payment_status || "",
            "Rescheduled": b.reschedule_count ? `Yes (${b.reschedule_count})` : "No",
            "Booked By": b.created_by_role || "User",
        })), "Appointments", "appointments");
    } catch (err) {
        return serverError(res, err);
    }
};

exports.appointment = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isId(id)) return fail(res, "Invalid appointment id");
        const row = await Booking.findOne({ _id: id, doctor: req.user._id })
            .select("-payment_gateway_request -payment_gateway_response")
            .populate(APPOINTMENT_POPULATE).lean();
        if (!row) return fail(res, "Appointment not found", 404);
        const [previous, prescriptions] = await Promise.all([
            Booking.find({ doctor: req.user._id, user: row.user?._id, _id: { $ne: row._id } })
                .select("manual_booking_id start_at status mode").sort({ start_at: -1 }).limit(10).lean(),
            Prescription.find({ doctor: req.user._id, user: row.user?._id }).populate("category", "title").sort({ createdAt: -1 }).limit(10).lean(),
        ]);
        return ok(res, { ...row, previous_visits: previous, prescriptions }, "Appointment details");
    } catch (err) {
        return serverError(res, err);
    }
};

exports.updateAppointmentStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        if (!isId(id)) return fail(res, "Invalid appointment id");
        if (!DOCTOR_STATUSES.includes(status)) return fail(res, `Status must be one of ${DOCTOR_STATUSES.join(", ")}`);
        const booking = await Booking.findOne({ _id: id, doctor: req.user._id });
        if (!booking) return fail(res, "Appointment not found", 404);
        if (["Completed", "Cancelled"].includes(booking.status)) return fail(res, `Appointment is already ${booking.status}`);
        booking.status = status;
        if (status === "Cancelled" && booking.booked_slot) {
            await Slot.deleteOne({ _id: booking.booked_slot }); // free the slot again
            booking.booked_slot = null;
        }
        if (status === "Cancelled") Object.assign(booking, { cancelled_at: new Date(), cancelled_by_role: "Doctor" });
        booking.pay_before = null; // no longer released when it is not paid
        await booking.save();
        // a paid one is listed for a refund, an open payment is closed
        if (status === "Cancelled") await bookingCancelled(await Booking.findById(booking._id));
        return ok(res, booking, "Appointment updated successfully");
    } catch (err) {
        return serverError(res, err);
    }
};

/* ------------------------------------------------- NEW APPOINTMENT / RESCHEDULE */
exports.clinics = async (req, res) => {
    try {
        const ids = doctorClinicIds(req.user);
        const rows = await User.find({ _id: { $in: ids }, role: "Clinic" }).select("name mobile address city profile_image").lean();
        // primary clinic first
        rows.sort((a, b) => ids.indexOf(String(a._id)) - ids.indexOf(String(b._id)));
        return ok(res, rows, "My clinics");
    } catch (err) {
        return serverError(res, err);
    }
};

// exact mobile lookup only – a doctor can't browse other patients
exports.patientLookup = async (req, res) => {
    try {
        const mobile = String(req.query.mobile || "").replace(/\D/g, "");
        if (mobile.length !== 10) return fail(res, "Enter a 10-digit mobile number");
        const u = await User.findOne({ mobile, role: "User" }).select("name mobile gender dob custom_request_id").lean();
        return ok(res, u || null, u ? "Patient found" : "No patient with this mobile number");
    } catch (err) {
        return serverError(res, err);
    }
};

// POST /appointments  { patient_id | patient{name,mobile,gender,dob}, date, slot_id | start_time+end_time, clinic_id, mode, service?, notes? }
exports.createAppointment = async (req, res) => {
    try {
        const out = await createAppointment(req.user, req.body, { paid: false });
        if (out.error) return fail(res, out.error, out.status);
        const row = await Booking.findById(out.booking._id).populate(APPOINTMENT_POPULATE).lean();
        return ok(res, row, "Appointment created");
    } catch (err) {
        return serverError(res, err);
    }
};

// PUT /appointments/:id/reschedule  { date, slot_id | start_time+end_time, clinic_id?, mode?, reason? }
exports.rescheduleAppointment = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isId(id)) return fail(res, "Invalid appointment id");
        const booking = await Booking.findOne({ _id: id, doctor: req.user._id });
        if (!booking) return fail(res, "Appointment not found", 404);
        const out = await rescheduleAppointment(req.user, booking, req.body);
        if (out.error) return fail(res, out.error, out.status);
        const row = await Booking.findById(id).populate(APPOINTMENT_POPULATE).lean();
        return ok(res, row, "Appointment rescheduled");
    } catch (err) {
        return serverError(res, err);
    }
};

/* ------------------------------------------------------------------ PATIENTS */
async function patientQuery(req) {
    const ids = await myPatientIds(req.user._id);
    const f = { _id: { $in: ids }, is_deleted: { $ne: true } };
    const { keyword, gender } = req.query;
    if (keyword) {
        const kw = escapeRegex(keyword);
        f.$or = [{ name: { $regex: kw, $options: "i" } }, { mobile: { $regex: kw, $options: "i" } }, { email: { $regex: kw, $options: "i" } }, { custom_request_id: { $regex: kw, $options: "i" } }];
    }
    if (gender) f.gender = { $regex: `^${escapeRegex(gender)}$`, $options: "i" };
    return f;
}

async function patientStats(doctorId, userIds) {
    const [visits, tests] = await Promise.all([
        Booking.aggregate([
            { $match: { doctor: new mongoose.Types.ObjectId(doctorId), user: { $in: userIds } } },
            { $group: { _id: "$user", visits: { $sum: 1 }, last_visit: { $max: "$start_at" } } },
        ]),
        MedicalTest.aggregate([{ $match: { user: { $in: userIds } } }, { $group: { _id: "$user", tests: { $sum: 1 } } }]),
    ]);
    const map = {};
    visits.forEach((v) => (map[v._id] = { visits: v.visits, last_visit: v.last_visit, tests: 0 }));
    tests.forEach((t) => (map[t._id] = { ...(map[t._id] || { visits: 0 }), tests: t.tests }));
    return map;
}

exports.patients = async (req, res) => {
    try {
        const { page, perPage, skip } = getPaging(req.query);
        const f = await patientQuery(req);
        const [totalDocs, rows] = await Promise.all([
            User.countDocuments(f),
            User.find(f).select(PATIENT_FIELDS).sort({ name: 1 }).skip(skip).limit(perPage).lean(),
        ]);
        const stats = await patientStats(req.user._id, rows.map((r) => r._id));
        const data = rows.map((r) => ({ ...r, age: ageOf(r.dob), ...(stats[r._id] || { visits: 0, tests: 0, last_visit: null }) }));
        return ok(res, data, "List of patients", { pagination: buildPagination(page, perPage, totalDocs) });
    } catch (err) {
        return serverError(res, err);
    }
};

exports.exportPatients = async (req, res) => {
    try {
        const f = await patientQuery(req);
        const rows = await User.find(f).select(PATIENT_FIELDS).sort({ name: 1 }).limit(10000).lean();
        const stats = await patientStats(req.user._id, rows.map((r) => r._id));
        return sendXlsx(res, rows.map((p, i) => ({
            "S.No": i + 1,
            "Patient ID": p.custom_request_id || "",
            "Name": p.name || "",
            "Mobile": p.mobile || "",
            "Email": p.email || "",
            "Gender": p.gender || "",
            "Age": ageOf(p.dob) ?? "",
            "Visits": stats[p._id]?.visits || 0,
            "Last Visit": fmt(stats[p._id]?.last_visit, "DD-MM-YYYY"),
            "Hearing Tests": stats[p._id]?.tests || 0,
            "Address": p.address || "",
        })), "Patients", "patients");
    } catch (err) {
        return serverError(res, err);
    }
};

exports.patient = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isId(id)) return fail(res, "Invalid patient id");
        const isMine = await Booking.exists({ doctor: req.user._id, user: id });
        if (!isMine) return fail(res, "Patient not found", 404);
        const [patient, appointments, hearing_tests, reports, prescriptions] = await Promise.all([
            User.findOne({ _id: id }).select(PATIENT_FIELDS + " marital_status about_yourself").lean(),
            Booking.find({ doctor: req.user._id, user: id }).select("-payment_gateway_request -payment_gateway_response")
                .populate("service", "title").populate("clinic", "name").sort({ start_at: -1 }).lean(),
            MedicalTest.find({ user: id, left_ear: { $not: { $size: 0 } } }).sort({ createdAt: -1 }).limit(20).lean(),
            UserOfflinePrescription.find({ user: id }).sort({ createdAt: -1 }).lean(),
            Prescription.find({ doctor: req.user._id, user: id }).populate("category", "title").sort({ createdAt: -1 }).lean(),
        ]);
        if (!patient) return fail(res, "Patient not found", 404);
        const hhie = await hhieForSessions(hearing_tests.map((t) => t.session_id).filter(Boolean));
        const tests = hearing_tests.map((t) => ({ ...t, hhie: hhie.get(String(t.session_id)) || null }));
        return ok(res, { patient: { ...patient, age: ageOf(patient.dob) }, appointments, hearing_tests: tests, reports, prescriptions }, "Patient details");
    } catch (err) {
        return serverError(res, err);
    }
};

/* ------------------------------------------------------------------ HEARING TESTS (audiometry) */
async function testQuery(req) {
    const ids = await myPatientIds(req.user._id);
    const { patient, from, to, status } = req.query;
    const f = { user: { $in: ids }, left_ear: { $exists: true, $not: { $size: 0 } } };
    if (patient && isId(patient)) f.user = ids.map(String).includes(String(patient)) ? patient : null;
    if (status) f.status = String(status);
    if (from || to) {
        f.createdAt = {};
        if (from) f.createdAt.$gte = moment.tz(from, TZ).startOf("day").toDate();
        if (to) f.createdAt.$lte = moment.tz(to, TZ).endOf("day").toDate();
    }
    return f;
}

// Pure-tone average (500, 1000, 2000, 4000 Hz) + WHO grade
function pta(ear = []) {
    const want = [500, 1000, 2000, 4000];
    const vals = want.map((hz) => ear.find((e) => Number(e.frequency) === hz)?.decibal).filter((v) => typeof v === "number");
    if (!vals.length) return { pta: null, grade: "N/A" };
    const avg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    const grade = avg <= 25 ? "Normal" : avg <= 40 ? "Mild" : avg <= 55 ? "Moderate" : avg <= 70 ? "Moderately Severe" : avg <= 90 ? "Severe" : "Profound";
    return { pta: avg, grade };
}

exports.hearingTests = async (req, res) => {
    try {
        const { page, perPage, skip } = getPaging(req.query);
        const f = await testQuery(req);
        const [totalDocs, rows] = await Promise.all([
            MedicalTest.countDocuments(f),
            MedicalTest.find(f).populate("user", PATIENT_FIELDS).populate("patient", "name mobile gender dob")
                .sort({ createdAt: -1 }).skip(skip).limit(perPage).lean(),
        ]);
        const hhie = await hhieForSessions(rows.map((t) => t.session_id).filter(Boolean));
        const data = rows.map((t) => ({ ...t, left_summary: pta(t.left_ear), right_summary: pta(t.right_ear), hhie: hhie.get(String(t.session_id)) || null }));
        return ok(res, data, "Hearing tests", { pagination: buildPagination(page, perPage, totalDocs) });
    } catch (err) {
        return serverError(res, err);
    }
};

exports.hearingTest = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isId(id)) return fail(res, "Invalid id");
        const ids = await myPatientIds(req.user._id);
        const t = await MedicalTest.findOne({ _id: id, user: { $in: ids } }).populate("user", PATIENT_FIELDS).populate("patient", "name mobile gender dob").lean();
        if (!t) return fail(res, "Hearing test not found", 404);
        const hhie = t.session_id ? (await hhieForSessions([t.session_id])).get(String(t.session_id)) : null;
        return ok(res, { ...t, left_summary: pta(t.left_ear), right_summary: pta(t.right_ear), hhie: hhie || null }, "Hearing test");
    } catch (err) {
        return serverError(res, err);
    }
};

exports.exportHearingTests = async (req, res) => {
    try {
        const f = await testQuery(req);
        const rows = await MedicalTest.find(f).populate("user", PATIENT_FIELDS).sort({ createdAt: -1 }).limit(10000).lean();
        const freqs = [250, 500, 1000, 2000, 4000, 6000, 8000];
        const hhie = await hhieForSessions(rows.map((t) => t.session_id).filter(Boolean));
        const hz = (f) => (Number(f) > 0 && Number(f) <= 20 ? Math.round(Number(f) * 1000) : Number(f));
        return sendXlsx(res, rows.map((t, i) => {
            const L = pta(t.left_ear), R = pta(t.right_ear);
            const row = {
                "S.No": i + 1,
                "Date": fmt(t.createdAt),
                "Patient ID": t.user?.custom_request_id || "",
                "Patient": t.user?.name || "",
                "Mobile": t.user?.mobile || "",
                "For Self": t.for_self,
                "Status": t.status,
                "Left PTA (dB)": L.pta ?? "",
                "Left Grade": L.grade,
                "Right PTA (dB)": R.pta ?? "",
                "Right Grade": R.grade,
                "HHIE Score": hhie.get(String(t.session_id)) ? `${hhie.get(String(t.session_id)).score}/${hhie.get(String(t.session_id)).max}` : "",
                "HHIE Category": hhie.get(String(t.session_id))?.category || "",
            };
            freqs.forEach((f0) => {
                row[`L ${f0}Hz`] = t.left_ear?.find((e) => hz(e.frequency) === f0)?.decibal ?? "";
                row[`R ${f0}Hz`] = t.right_ear?.find((e) => hz(e.frequency) === f0)?.decibal ?? "";
            });
            return row;
        }), "Hearing Tests", "hearing-tests");
    } catch (err) {
        return serverError(res, err);
    }
};

/* ------------------------------------------------------------------ PRESCRIPTIONS */
exports.prescriptionCategories = async (req, res) => {
    try {
        return ok(res, await PrescriptionCategory.find().sort({ title: 1 }).lean(), "Prescription categories");
    } catch (err) {
        return serverError(res, err);
    }
};

exports.prescriptions = async (req, res) => {
    try {
        const { page, perPage, skip } = getPaging(req.query);
        const f = { doctor: req.user._id };
        if (req.query.patient && isId(req.query.patient)) f.user = req.query.patient;
        if (req.query.category && isId(req.query.category)) f.category = req.query.category;
        if (req.query.keyword) f.text = { $regex: escapeRegex(req.query.keyword), $options: "i" };
        const [totalDocs, rows] = await Promise.all([
            Prescription.countDocuments(f),
            Prescription.find(f).populate("user", PATIENT_FIELDS).populate("category", "title").sort({ createdAt: -1 }).skip(skip).limit(perPage).lean(),
        ]);
        return ok(res, rows, "List of prescriptions", { pagination: buildPagination(page, perPage, totalDocs) });
    } catch (err) {
        return serverError(res, err);
    }
};

async function validatePrescription(req) {
    const { user, category, text } = req.body;
    if (!isId(user)) return "Please select a patient";
    if (!isId(category)) return "Please select a category";
    if (!text || String(text).trim().length < 2) return "Prescription text is required";
    if (String(text).length > 10000) return "Prescription is too long";
    if (!(await Booking.exists({ doctor: req.user._id, user }))) return "You can only write prescriptions for your own patients";
    if (!(await PrescriptionCategory.exists({ _id: category }))) return "Invalid category";
    return null;
}

exports.createPrescription = async (req, res) => {
    try {
        const error = await validatePrescription(req);
        if (error) return fail(res, error);
        const { user, category, text } = req.body;
        const row = await Prescription.create({ user, category, text: String(text).trim(), doctor: req.user._id });
        return ok(res, row, "Prescription saved successfully", { status: 201 });
    } catch (err) {
        return serverError(res, err);
    }
};

exports.updatePrescription = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isId(id)) return fail(res, "Invalid id");
        const error = await validatePrescription(req);
        if (error) return fail(res, error);
        const { user, category, text } = req.body;
        const row = await Prescription.findOneAndUpdate({ _id: id, doctor: req.user._id }, { $set: { user, category, text: String(text).trim() } }, { new: true });
        if (!row) return fail(res, "Prescription not found", 404);
        return ok(res, row, "Prescription updated successfully");
    } catch (err) {
        return serverError(res, err);
    }
};

exports.deletePrescription = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isId(id)) return fail(res, "Invalid id");
        const r = await Prescription.deleteOne({ _id: id, doctor: req.user._id });
        if (!r.deletedCount) return fail(res, "Prescription not found", 404);
        return ok(res, null, "Prescription deleted successfully");
    } catch (err) {
        return serverError(res, err);
    }
};

/* ------------------------------------------------------------------ PROFILE */
const PROFILE_EDITABLE = ["name", "gender", "dob", "address", "about_yourself", "experience", "educational_qualification", "languages", "mode", "pincode"];

exports.profile = async (req, res) => {
    try {
        const me = await User.findOne({ _id: req.user._id })
            .select("-aadhaar_number -aadhaar_front -aadhaar_back -pan_number -pan_image -fcm_token")
            .populate("clinic", "name mobile email address profile_image")
            .populate("clinics", "name mobile email address profile_image")
            .populate("category", "title").populate("category_fee.category", "title")
            .populate("state", "title").populate("city", "title").lean();
        delete me.password; delete me.jwt_token;
        return ok(res, me, "Profile");
    } catch (err) {
        return serverError(res, err);
    }
};

exports.updateProfile = async (req, res) => {
    try {
        const data = {};
        for (const k of PROFILE_EDITABLE) {
            if (req.body[k] === undefined) continue;
            let v = req.body[k];
            if (["languages", "mode"].includes(k)) {
                if (typeof v === "string") { try { v = JSON.parse(v); } catch (_) { v = v.split(",").map((s) => s.trim()).filter(Boolean); } }
                if (!Array.isArray(v)) continue;
                v = v.map(String).slice(0, 20);
                if (k === "mode") v = v.filter((m) => ["Home", "Clinic", "Online"].includes(m));
            } else {
                v = String(v).trim().slice(0, 2000);
                if (k === "dob") {
                    if (!v) continue;
                    if (isNaN(new Date(v))) return fail(res, "Invalid date of birth");
                }
            }
            data[k] = v;
        }
        if (data.name !== undefined && data.name.length < 2) return fail(res, "Name is required");
        if (req.file) data.profile_image = req.file.path;
        const me = await User.findOneAndUpdate({ _id: req.user._id }, { $set: data }, { new: true, runValidators: true })
            .select("-aadhaar_number -aadhaar_front -aadhaar_back -pan_number -pan_image -fcm_token");
        return ok(res, me, "Profile updated successfully");
    } catch (err) {
        return serverError(res, err);
    }
};

exports.changePassword = async (req, res) => {
    try {
        const current = String(req.body.current_password || "");
        const next = String(req.body.new_password || "");
        if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) {
            return fail(res, "New password must be at least 8 characters and contain letters and numbers");
        }
        const me = await User.findOne({ _id: req.user._id }).select("+password");
        if (!verifyPassword(current, me.password)) return fail(res, "Current password is incorrect", 400);
        me.password = next; // hashed by the model pre-save hook
        await me.save();
        return ok(res, null, "Password changed successfully");
    } catch (err) {
        return serverError(res, err);
    }
};
