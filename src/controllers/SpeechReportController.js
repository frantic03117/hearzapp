/**
 * Speech Therapy and Language Assessment Reports.
 *   app          /speech-report/from-session, /upload, /mine, /:id, /:id/pdf-link
 *   admin panel  /speech-report (list, export, create, update, delete)
 *   doctor panel /doctor-panel/speech-reports (only the doctor's own patients)
 */
const fs = require("fs");
const mongoose = require("mongoose");
const moment = require("moment-timezone");
const jwt = require("jsonwebtoken");
const XLSX = require("xlsx");
const { SECRET_KEY } = require("../utils/config");
const User = require("../models/User");
const Booking = require("../models/Booking");
const UserTest = require("../models/UserTest");
const N = require("../services/notifications");
const SpeechReport = require("../models/SpeechReport");
const { SEVERITIES, SECTION_KEYS } = SpeechReport;
const { STAFF, same } = require("../services/sessions");
const { doctorClinicIds } = require("../services/schedule");
const { SECTIONS, fromSession, addMissing, personOf } = require("../services/speechReport");
const { speechReportPdf } = require("../services/speechReportPdf");
const { ok, fail, serverError, getPaging, buildPagination, escapeRegex } = require("../utils/response");

const TZ = "Asia/Kolkata";
const WRITERS = ["Admin", "SubAdmin"];
const isId = (v) => typeof v !== "object" && mongoose.isValidObjectId(v) && String(v).length === 24;
const isStaff = (u) => STAFF.includes(u.role);
const isDoctor = (u) => u.role === "Doctor";
const day = (v) => (v ? moment(v).tz(TZ).format("DD-MM-YYYY") : "");
/** "Today" gets the current time, so the newest report of a day is on top. */
const timeOn = (d) => (day(d) === day(new Date()) ? new Date() : d.toDate());
const TITLES = { language: "Language Assessment Report", therapy: "Speech Therapy Report" };
const PATIENT_FIELDS = "name mobile email gender dob custom_request_id profile_image";
const populate = (staff) => [
    { path: "user", select: staff ? PATIENT_FIELDS : "name" },
    { path: "patient", select: staff ? PATIENT_FIELDS : "name" },
    { path: "doctor", select: "name educational_qualification" },
    { path: "clinic", select: "name address mobile" },
];

/* ------------------------------------------------------------------ who may do what */
const patientsOf = (doctorId) => Booking.distinct("user", { doctor: doctorId });

async function canSee(report, me) {
    if (isStaff(me)) return true;
    if (same(report.user, me._id) || same(report.patient, me._id)) return true;
    return isDoctor(me) && !!(await Booking.exists({ doctor: me._id, user: { $in: [report.user, report.patient].filter(Boolean).map((x) => x._id ?? x) } }));
}
/** Admins edit every report, a doctor those of his patients that belong to no other doctor. */
function canEdit(report, me) {
    if (WRITERS.includes(me.role)) return true;
    return isDoctor(me) && (!report.doctor || same(report.doctor, me._id));
}
function canDelete(report, me) {
    if (WRITERS.includes(me.role)) return true;
    if (isDoctor(me)) return report.source === "staff" && same(report.doctor, me._id);
    return report.source === "upload" && report.status !== "reviewed" && same(report.user, me._id);
}

/** Report for the client: section titles, and what this account may do with it. */
function view(report, me) {
    const r = report.toObject ? report.toObject() : report;
    const { is_deleted, history, ...data } = r;
    const staff = isStaff(me) || isDoctor(me);
    return {
        ...data,
        sections: (r.sections || []).map((s) => ({ ...s, title: SECTIONS[s.key]?.title ?? s.key })),
        ...(staff ? { history } : {}),
        can_edit: canEdit(r, me),
        can_delete: canDelete(r, me),
        // an upload has no content of its own until a therapist fills it in
        has_pdf: r.source !== "upload" || r.status === "reviewed",
    };
}

async function find(id, me) {
    if (!isId(id)) return null;
    const report = await SpeechReport.findOne({ _id: id, is_deleted: false }).populate(populate(isStaff(me) || isDoctor(me)));
    // the same answer for a missing and for somebody else's report
    return report && (await canSee(report, me)) ? report : null;
}

/* ------------------------------------------------------------------ lists */
async function filterOf(q, me) {
    const f = { is_deleted: false };
    const and = [];
    if (isDoctor(me)) {
        const ids = await patientsOf(me._id);
        and.push({ $or: [{ user: { $in: ids } }, { patient: { $in: ids } }] });
    }
    for (const [key, values] of [["type", ["language", "therapy"]], ["source", ["auto", "upload", "staff"]], ["status", ["screening", "reviewed"]]]) {
        if (values.includes(q[key])) f[key] = q[key];
    }
    if (isId(q.user)) and.push({ $or: [{ user: q.user }, { patient: q.user }] });
    if (q.keyword) {
        const like = { $regex: escapeRegex(q.keyword), $options: "i" };
        const ids = await User.find({ $or: [{ name: like }, { mobile: like }, { custom_request_id: like }] }).limit(500).distinct("_id");
        and.push({ $or: [{ "person.name": like }, { report_no: like }, { user: { $in: ids } }, { patient: { $in: ids } }] });
    }
    const range = {};
    if (moment(q.from, "YYYY-MM-DD", true).isValid()) range.$gte = moment.tz(q.from, TZ).startOf("day").toDate();
    if (moment(q.to, "YYYY-MM-DD", true).isValid()) range.$lte = moment.tz(q.to, TZ).endOf("day").toDate();
    if (Object.keys(range).length) f.report_date = range;
    if (and.length) f.$and = and;
    return f;
}

async function sendList(res, f, query, me) {
    const { page, perPage, skip } = getPaging(query, 25);
    const [totalDocs, rows] = await Promise.all([
        SpeechReport.countDocuments(f),
        SpeechReport.find(f).select("-history").populate(populate(isStaff(me) || isDoctor(me))).sort({ report_date: -1, _id: -1 }).skip(skip).limit(perPage).lean(),
    ]);
    return ok(res, rows.map((r) => view(r, me)), "Speech reports", { pagination: buildPagination(page, perPage, totalDocs) });
}

exports.mine = async (req, res) => {
    try {
        await addMissing([req.user._id]);
        return await sendList(res, { is_deleted: false, $or: [{ user: req.user._id }, { patient: req.user._id }] }, req.query, req.user);
    } catch (err) {
        return serverError(res, err);
    }
};

exports.list = async (req, res) => {
    try {
        await addMissing(isDoctor(req.user) ? await patientsOf(req.user._id) : null);
        return await sendList(res, await filterOf(req.query, req.user), req.query, req.user);
    } catch (err) {
        return serverError(res, err);
    }
};

exports.exportXlsx = async (req, res) => {
    try {
        const reports = await SpeechReport.find(await filterOf(req.query, req.user)).select("-history").populate(populate(true)).sort({ report_date: -1 }).limit(10000).lean();
        const rows = reports.map((r, i) => ({
            "S.No": i + 1,
            "Report no": r.report_no,
            "Date": day(r.report_date),
            "Type": TITLES[r.type],
            "Made by": { auto: "App questionnaire", upload: "Patient upload", staff: "Therapist" }[r.source],
            "Status": r.status === "reviewed" ? "Reviewed" : "Not reviewed",
            "Patient": r.person?.name || "",
            "Age": r.person?.age ?? "",
            "Gender": r.person?.gender || "",
            "Mobile": (r.for_self === "No" ? r.patient?.mobile : (r.patient ?? r.user)?.mobile) || "",
            "Account": [r.user?.name, r.user?.mobile].filter(Boolean).join(" "),
            "Therapist": r.doctor?.name || "",
            "Clinic": r.clinic?.name || "",
            ...Object.fromEntries(SECTION_KEYS.map((k) => [SECTIONS[k].title, r.sections?.find((s) => s.key === k)?.severity ?? ""])),
            "Session no": r.therapy?.session_no ?? "",
            "Session date": day(r.therapy?.session_date),
            "Progress %": r.therapy?.progress_percent ?? "",
            "Next session": day(r.therapy?.next_session),
            "Diagnosis": r.diagnosis || "",
            "Advice": r.recommendations || "",
        }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: "No records" }]), "Speech reports");
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="speech-reports-${moment().tz(TZ).format("YYYYMMDD-HHmm")}.xlsx"`);
        return res.send(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
    } catch (err) {
        return serverError(res, err);
    }
};

exports.detail = async (req, res) => {
    try {
        const report = await find(req.params.id, req.user);
        return report ? ok(res, view(report, req.user), "Speech report") : fail(res, "Report not found", 404);
    } catch (err) {
        return serverError(res, err);
    }
};

/* ------------------------------------------------------------------ PDF */
async function sendPdf(res, report) {
    if (report.source === "upload" && report.status !== "reviewed") return fail(res, "Open the uploaded file instead", 404);
    let pdf;
    try {
        pdf = await speechReportPdf(report.toObject());
    } catch (err) {
        if (err.code !== "MODULE_NOT_FOUND") throw err;
        console.error('PDF package missing. Run "npm install" in the API folder.', err.message);
        return fail(res, "PDF download is not available right now", 503);
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Disposition", `attachment; filename="${report.type === "therapy" ? "speech-therapy" : "language-assessment"}-${report.report_no}.pdf"`);
    return res.send(pdf);
}

exports.pdf = async (req, res) => {
    try {
        const report = await find(req.params.id, req.user);
        return report ? await sendPdf(res, report) : fail(res, "Report not found", 404);
    } catch (err) {
        return serverError(res, err);
    }
};

/** A phone downloads with its browser, which has no login. So the app gets a link that works for 10 minutes. */
exports.pdfLink = async (req, res) => {
    try {
        const report = await find(req.params.id, req.user);
        if (!report) return fail(res, "Report not found", 404);
        const key = jwt.sign({ speech_report: String(report._id), by: String(req.user._id) }, SECRET_KEY, { expiresIn: "10m" });
        return ok(res, { path: `speech-report/pdf/${key}`, expires_in: 600 }, "Download link");
    } catch (err) {
        return serverError(res, err);
    }
};

exports.pdfByKey = async (req, res) => {
    try {
        let id, by, iat;
        try {
            ({ speech_report: id, by, iat } = jwt.verify(req.params.key, SECRET_KEY, { algorithms: ["HS256"] }));
        } catch (_) { /* answered below */ }
        const report = isId(id) ? await SpeechReport.findOne({ _id: id, is_deleted: false }).populate(populate(false)) : null;
        // the owner is told, not the therapist who looks at it
        if (report && by && req.method === "GET" && same(report.user, by)) {
            res.on("finish", () => { if (res.statusCode === 200) N.later(() => N.pdfDownloaded(by, report, `${id}:${iat}`)); });
        }
        return report ? await sendPdf(res, report) : fail(res, "This download link has expired. Open the report in the app and try again.", 404);
    } catch (err) {
        return serverError(res, err);
    }
};

/* ------------------------------------------------------------------ app: automatic report and upload */
const ageFrom = (v) => {
    const n = Number(v);
    return v === "" || v === null || v === undefined || !Number.isInteger(n) || n < 0 || n > 119 ? null : n;
};

exports.fromSession = async (req, res) => {
    try {
        const { session_id, person_name, person_age } = req.body;
        const session = isId(session_id) ? await UserTest.findById(session_id).select("user").lean() : null;
        if (!session || !(same(session.user, req.user._id) || isStaff(req.user))) return fail(res, "Test session not found", 404);
        const report = await fromSession(session_id, { name: String(person_name ?? "").trim().slice(0, 100), age: ageFrom(person_age) });
        if (!report || report.is_deleted) return fail(res, "No speech questions were answered in this test", 422);
        N.later(() => N.speechReportMade(report));
        await report.populate(populate(false));
        return ok(res, view(report, req.user), "Language assessment report");
    } catch (err) {
        return serverError(res, err);
    }
};

const START = { pdf: "25504446", png: "89504e47", jpg: "ffd8ff" };
const drop = (file) => file && fs.unlink(file.path, () => {});

exports.upload = async (req, res) => {
    try {
        const refuse = (message) => { drop(req.file); return fail(res, message); };
        if (!req.file) return fail(res, "Choose a PDF or photo of the report");
        const { type, title, report_date, for_self, person_name, person_age } = req.body;
        if (!TITLES[type]) return refuse("Choose the type of report");
        // by content, not by the file name
        const handle = await fs.promises.open(req.file.path);
        const start = (await handle.read(Buffer.alloc(8), 0, 8, 0)).buffer.toString("hex");
        await handle.close();
        if (!Object.values(START).some((s) => start.startsWith(s))) return refuse("The file must be a PDF, JPG or PNG");
        const at = report_date ? moment.tz(String(report_date), "YYYY-MM-DD", true, TZ) : moment();
        if (!at.isValid() || at.isAfter(moment().add(1, "day"))) return refuse("The report date is not correct");
        const other = for_self === "No";
        const name = String(person_name ?? "").trim().slice(0, 100);
        if (other && !name) return refuse("Enter the name of the person");
        const report = await SpeechReport.create({
            type, source: "upload", title: String(title ?? "").trim().slice(0, 150) || TITLES[type], report_date: timeOn(at),
            user: req.user._id, patient: other ? null : req.user._id, for_self: other ? "No" : "Yes",
            person: other ? { name, age: ageFrom(person_age) } : personOf(req.user),
            file: req.file.path.replace(/\\/g, "/"),
        });
        await report.populate(populate(false));
        return ok(res, view(report, req.user), "Report uploaded", { status: 201 });
    } catch (err) {
        drop(req.file);
        return serverError(res, err);
    }
};

/* ------------------------------------------------------------------ therapist: create, edit */
const LABELS = {
    title: "Title", report_date: "Report date", "person.name": "Patient name", "person.age": "Age", "person.gender": "Gender",
    test_used: "Test used", diagnosis: "Diagnosis", recommendations: "Advice", doctor: "Therapist",
    "therapy.session_no": "Session no", "therapy.session_date": "Session date", "therapy.duration_min": "Duration (min)", "therapy.goals": "Goals",
    "therapy.activities": "Activities", "therapy.progress_percent": "Progress %", "therapy.observations": "Observations",
    "therapy.home_practice": "Home practice", "therapy.next_session": "Next session",
};
class Invalid extends Error {}

/** Puts the sent fields into the report. Fields that are not sent stay as they are. */
function apply(report, body) {
    const text = (path, max, required) => {
        const v = path.split(".").reduce((o, k) => o?.[k], body);
        if (v === undefined) return;
        const s = String(v ?? "").trim();
        if (required && !s) throw new Invalid(`${LABELS[path]} is required`);
        if (s.length > max) throw new Invalid(`${LABELS[path]} is too long (at most ${max} characters)`);
        report.set(path, s);
    };
    const number = (path, min, max, required) => {
        const v = path.split(".").reduce((o, k) => o?.[k], body);
        if (v === undefined) return;
        if (v === null || v === "") {
            if (required) throw new Invalid(`${LABELS[path]} is required`);
            return report.set(path, null);
        }
        const n = Number(v);
        if (!Number.isInteger(n) || n < min || n > max) throw new Invalid(`${LABELS[path]} must be a whole number from ${min} to ${max}`);
        report.set(path, n);
    };
    const dateField = (path, { required, past } = {}) => {
        const v = path.split(".").reduce((o, k) => o?.[k], body);
        if (v === undefined) return;
        if (!v) {
            if (required) throw new Invalid(`${LABELS[path]} is required`);
            return report.set(path, null);
        }
        const d = moment.tz(String(v).slice(0, 10), "YYYY-MM-DD", true, TZ);
        if (!d.isValid()) throw new Invalid(`${LABELS[path]} is not a correct date`);
        if (past && d.isAfter(moment().tz(TZ).endOf("day"))) throw new Invalid(`${LABELS[path]} can't be in the future`);
        // keep the time of day when the day is the same
        const old = report.get(path);
        if (!old || day(old) !== d.format("DD-MM-YYYY")) report.set(path, timeOn(d));
    };
    text("title", 150, true);
    text("person.name", 100, true);
    number("person.age", 0, 119);
    text("person.gender", 20);
    dateField("report_date", { required: true, past: true });
    text("diagnosis", 5000);
    text("recommendations", 5000);
    if (report.type === "language") {
        text("test_used", 200);
        if (body.sections !== undefined) {
            if (!Array.isArray(body.sections)) throw new Invalid("Sections must be a list");
            const old = new Map(report.sections.map((s) => [s.key, s.toObject()]));
            for (const s of body.sections) {
                if (!SECTION_KEYS.includes(s?.key)) throw new Invalid("Unknown section");
                if (s.severity !== undefined && !SEVERITIES.includes(s.severity)) throw new Invalid(`${SECTIONS[s.key].title}: choose a result from the list`);
                const note = s.note === undefined ? undefined : String(s.note ?? "").trim();
                if (note?.length > 2000) throw new Invalid(`${SECTIONS[s.key].title}: the notes are too long`);
                const before = old.get(s.key) ?? { key: s.key, severity: "Not assessed", findings: [], note: "" };
                old.set(s.key, { ...before, severity: s.severity ?? before.severity, note: note ?? before.note });
            }
            report.sections = SECTION_KEYS.filter((k) => old.has(k)).map((k) => old.get(k));
        }
    } else {
        if (!report.therapy) report.therapy = {};
        number("therapy.session_no", 1, 999, true);
        dateField("therapy.session_date", { required: true, past: true });
        number("therapy.duration_min", 1, 600);
        number("therapy.progress_percent", 0, 100);
        for (const k of ["goals", "activities", "observations", "home_practice"]) text(`therapy.${k}`, 5000);
        dateField("therapy.next_session");
    }
}

/** Clinic where the doctor saw this patient last, otherwise his main clinic. */
async function clinicOf(doctor, userIds) {
    const visit = await Booking.findOne({ doctor: doctor._id, user: { $in: userIds.filter(Boolean) }, clinic: { $ne: null }, status: { $ne: "Cancelled" } }).sort({ start_at: -1 }).select("clinic").lean();
    return visit?.clinic ?? doctorClinicIds(doctor)[0] ?? null;
}

/** The logged-in doctor, or the one an admin chose. */
async function setDoctor(report, body, me) {
    let doctor = null;
    if (isDoctor(me)) doctor = me;
    else if (body.doctor !== undefined) {
        if (!body.doctor) { report.doctor = null; report.clinic = null; return; }
        doctor = isId(body.doctor) ? await User.findOne({ _id: body.doctor, role: "Doctor", is_deleted: { $ne: true } }) : null;
        if (!doctor) throw new Invalid("Choose a doctor from the list");
    }
    if (!doctor || same(report.doctor, doctor._id)) return;
    report.doctor = doctor._id;
    report.clinic = await clinicOf(doctor, [report.user, report.patient].map((x) => x?._id ?? x));
}

const snapshot = (r) => {
    const o = r.toObject({ depopulate: true });
    const out = {};
    for (const [path, label] of Object.entries(LABELS)) {
        const v = path.split(".").reduce((x, k) => x?.[k], o);
        out[label] = v instanceof Date ? day(v) : v === null || v === undefined ? "" : String(v);
    }
    for (const s of o.sections || []) {
        out[SECTIONS[s.key].title] = s.severity;
        out[`${SECTIONS[s.key].title}: notes`] = s.note || "";
    }
    return out;
};
const review = (report, me, action, changes) => {
    report.status = "reviewed";
    report.reviewed_by = me.name || me.role;
    report.reviewed_at = new Date();
    report.history.push({ by: me._id, name: me.name || "", role: me.role, action, changes });
};

exports.create = async (req, res) => {
    try {
        const me = req.user;
        const { type, user } = req.body;
        if (!TITLES[type]) return fail(res, "Choose the type of report");
        const patient = isId(user) ? await User.findOne({ _id: user, role: { $nin: ["Doctor", "Clinic", ...STAFF] }, is_deleted: { $ne: true } }).select("name dob gender").lean() : null;
        if (!patient) return fail(res, "Please select a patient");
        if (isDoctor(me) && !(await Booking.exists({ doctor: me._id, user: patient._id }))) return fail(res, "You can only write reports for your own patients", 403);
        const report = new SpeechReport({
            type, source: "staff", title: TITLES[type], user: patient._id, patient: patient._id, person: personOf(patient),
            sections: type === "language" ? SECTION_KEYS.map((key) => ({ key })) : [],
            therapy: type === "therapy" ? { session_no: await nextSession(patient._id), session_date: new Date() } : null,
        });
        apply(report, req.body);
        if (type === "therapy" && !report.therapy.goals && !report.therapy.activities) return fail(res, "Write the goals or the activities of the session");
        if (type === "language" && !report.diagnosis && report.sections.every((s) => s.severity === "Not assessed")) return fail(res, "Choose the result of at least one area, or write a diagnosis");
        // the date of a session report is the date of the session
        if (type === "therapy" && !req.body.report_date) report.report_date = report.therapy.session_date;
        await setDoctor(report, req.body, me);
        review(report, me, "Created", []);
        await report.save();
        await report.populate(populate(true));
        return ok(res, view(report, me), "Report saved", { status: 201 });
    } catch (err) {
        return err instanceof Invalid ? fail(res, err.message) : serverError(res, err);
    }
};

exports.update = async (req, res) => {
    try {
        const me = req.user;
        const report = await find(req.params.id, me);
        if (!report) return fail(res, "Report not found", 404);
        if (!canEdit(report, me)) return fail(res, "This report belongs to another doctor, so you can't change it", 403);
        // two people editing at once: the second one gets a message instead of overwriting
        if (req.body.updatedAt && new Date(req.body.updatedAt).getTime() !== report.updatedAt.getTime()) {
            return fail(res, "This report was changed by someone else meanwhile. Reload it and make your changes again.", 409);
        }
        const before = snapshot(report);
        const doctorBefore = report.doctor?.name ?? "";
        apply(report, req.body);
        await setDoctor(report, req.body, me);
        const after = snapshot(report);
        if (before.Therapist !== after.Therapist) {
            before.Therapist = doctorBefore;
            after.Therapist = report.doctor ? (await User.findById(report.doctor).select("name").lean())?.name ?? "" : "";
        }
        const cut = (s) => (s.length > 300 ? `${s.slice(0, 300)}…` : s);
        const changes = Object.keys(after).filter((k) => (before[k] ?? "") !== after[k]).map((k) => ({ field: k, from: cut(before[k] ?? ""), to: cut(after[k]) }));
        review(report, me, report.status === "reviewed" ? "Edited" : "Reviewed", changes);
        await report.save();
        await report.populate(populate(true));
        return ok(res, view(report, me), "Report saved");
    } catch (err) {
        return err instanceof Invalid ? fail(res, err.message) : serverError(res, err);
    }
};

exports.remove = async (req, res) => {
    try {
        const report = await find(req.params.id, req.user);
        if (!report) return fail(res, "Report not found", 404);
        if (!canDelete(report, req.user)) return fail(res, "You can't delete this report", 403);
        // only hidden: an automatic report would otherwise be made again from its test
        report.is_deleted = true;
        report.history.push({ by: req.user._id, name: req.user.name || "", role: req.user.role, action: "Deleted", changes: [] });
        await report.save();
        return ok(res, null, "Report deleted");
    } catch (err) {
        return serverError(res, err);
    }
};

/** Number of the patient's next therapy session, for the form. */
async function nextSession(userId) {
    const last = await SpeechReport.findOne({ type: "therapy", is_deleted: false, patient: userId, "therapy.session_no": { $gt: 0 } }).sort({ "therapy.session_no": -1 }).select("therapy.session_no therapy.goals").lean();
    return (last?.therapy?.session_no ?? 0) + 1;
}
exports.next = async (req, res) => {
    try {
        const { user } = req.query;
        if (!isId(user)) return fail(res, "Please select a patient");
        if (isDoctor(req.user) && !(await Booking.exists({ doctor: req.user._id, user }))) return fail(res, "Patient not found", 404);
        const last = await SpeechReport.findOne({ type: "therapy", is_deleted: false, patient: user }).sort({ "therapy.session_no": -1 }).select("therapy.goals").lean();
        return ok(res, { session_no: await nextSession(user), goals: last?.therapy?.goals ?? "" }, "Next session");
    } catch (err) {
        return serverError(res, err);
    }
};
