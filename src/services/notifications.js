/**
 * Notifications: who gets what, and when.
 * They are shown in the app and in the panels. A push to the phone (Firebase) can be added in `save`.
 * Nothing here may break the request that caused it, so the callers use `later`.
 */
const mongoose = require("mongoose");
const Admin = require("../models/Admin");
const Booking = require("../models/Booking");
const Notification = require("../models/Notification");
const NotificationMessage = require("../models/NotificationMessage");
const TestAttempt = require("../models/TestAttempt");
const TestQuestion = require("../models/TestQuestion");
const User = require("../models/User");
const UserTest = require("../models/UserTest");
const { speechTest } = require("./speechReport");

const STAFF = ["Admin", "SubAdmin", "Employee"];
const NOT_PATIENT = ["Doctor", "Clinic", ...STAFF];
// people added by "test for others" have no role: they are normal users
const IS_USER = { role: { $nin: NOT_PATIENT }, is_deleted: { $ne: true } };
const IS_THERAPIST = { role: "Doctor", is_deleted: { $ne: true } };
const HEARING_QUESTIONS = "6932d791891ce7df3a23789e"; // HHIE, see services/testReport.js

/** Runs after the response. A problem is only written to the log. */
const later = (job) => { setImmediate(() => Promise.resolve().then(job).catch((e) => console.error("Notification failed:", e))); };

/**
 * Saves notifications [{ user, type, title, body, link, key }].
 * One with a known key is left as it is, or gets the new text with `replace`.
 */
async function save(items, { replace = false } = {}) {
    if (!items.length) return;
    const ops = items.map(({ user, key, ...rest }) => (key
        ? { updateOne: { filter: { user, key }, update: replace ? { $set: rest, $setOnInsert: { read_at: null } } : { $setOnInsert: { ...rest, read_at: null } }, upsert: true } }
        : { insertOne: { document: { user, ...rest } } }));
    try {
        await Notification.bulkWrite(ops, { ordered: false });
    } catch (e) {
        if (e.code !== 11000) throw e; // two equal events at the same moment
    }
}

/** Accounts that work in the admin panel. */
async function adminIds() {
    const [users, admins] = await Promise.all([
        User.find({ role: { $in: STAFF }, is_deleted: { $ne: true } }).distinct("_id"),
        Admin.find({ is_active: true }).distinct("_id"),
    ]);
    return [...users, ...admins];
}
/** Therapists who treat this patient: an appointment in the last six months or later. */
const therapistIds = (patient) => Booking.distinct("doctor", {
    user: patient, status: { $nin: ["Cancelled", "cancelled"] }, start_at: { $gte: new Date(Date.now() - 180 * 86400000) },
});
const nameOf = (u) => String(u?.name || "").trim() || u?.mobile || "A user";

/* ------------------------------------------------------------------ events */

/** The account is complete: a welcome, and a note for the admins. */
async function accountCreated(user) {
    const therapist = user.role === "Doctor";
    await save([{
        user: user._id, type: "welcome", key: "welcome", title: "Welcome to SoftHear",
        body: therapist
            ? "Your therapist account is ready. You find your appointments and patients here."
            : "Your account is ready. Take a hearing, speech or vertigo test, or book an appointment with our experts.",
    }]);
    const admins = await adminIds();
    await save(admins.map((a) => ({
        user: a, type: "account", key: `account:${user._id}`,
        title: therapist ? "New therapist account" : "New user account",
        body: [nameOf(user), user.name ? user.mobile : ""].filter(Boolean).join(" · "),
        link: { screen: therapist ? "doctor" : "user", id: user._id },
    })));
}

/**
 * First login of somebody whose account was made by the clinic or by a relative.
 * Without a login before, `jwt_token` is empty. The key makes sure that nobody is welcomed twice.
 */
const firstLogin = (user) => (user.jwt_token || NOT_PATIENT.includes(user.role) ? null : save([{
    user: user._id, type: "welcome", key: "welcome", title: "Welcome to SoftHear",
    body: "Your account is ready. Take a hearing, speech or vertigo test, or book an appointment with our experts.",
}]));

/**
 * A test is finished: the owner of the account, his therapists and the admins are told.
 * test: { user, person (name, when somebody else was tested), what: "hearing test", key, link, body }
 */
async function testFinished({ user, person, what, key, link, body, replace }) {
    const owner = await User.findById(user).select("name mobile role").lean();
    if (!owner) return;
    const to = { ...link, user: owner._id };
    const who = person || nameOf(owner);
    const [therapists, admins] = await Promise.all([therapistIds(owner._id), adminIds()]);
    const staff = (id) => ({
        user: id, type: "test", key, link: to, title: `${who} finished a ${what}`,
        body: person && person !== owner.name ? `Done in ${nameOf(owner)}'s account.` : "Open it to see the result.",
    });
    const all = new Map([...admins, ...therapists].map((id) => [String(id), staff(id)]));
    all.set(String(owner._id), { user: owner._id, type: "test", key, link: to, title: person ? `${person}'s ${what} is complete` : `Your ${what} is complete`, body });
    await save([...all.values()], { replace });
}

/** After an ear of the hearing test was saved: finished when both ears have values. */
async function hearingTestSaved(test) {
    if (!test?.left_ear?.length || !test?.right_ear?.length) return;
    const person = test.for_self === "No" && test.patient ? await User.findById(test.patient).select("name").lean() : null;
    await testFinished({
        user: test.user, person: person?.name, what: "hearing test", key: `test:${test._id}`,
        link: { screen: "hearing_test", id: test._id }, body: "Your audiogram is saved in My Reports.",
    });
}

/** After an answer was saved: finished when every question of the test has one. */
async function answerSaved({ session_id, test_name, user }) {
    const total = await TestQuestion.countDocuments({ test_name });
    const answered = await TestAttempt.distinct("question", { session_id, test_name, user });
    if (!total || answered.length < total) return;
    const session = await UserTest.findById(session_id).select("patient for_self").populate({ path: "patient", model: "User", select: "name" }).lean();
    const speech = await speechTest();
    const isSpeech = speech && String(speech._id) === String(test_name);
    const title = String((await TestAttempt.findOne({ session_id, test_name }).select("test_title").lean())?.test_title || "").trim();
    const what = isSpeech ? "speech test"
        : String(test_name) === HEARING_QUESTIONS ? "hearing questionnaire"
            : !title ? "questionnaire" : /test|questionnaire/i.test(title) ? title.toLowerCase() : `${title.toLowerCase()} test`;
    await testFinished({
        user, person: session?.for_self === "No" ? session.patient?.name : null, what, key: `test:${session_id}:${test_name}`,
        link: { screen: "questionnaire", id: session_id }, body: "Your answers are saved in My Questionnaires.",
    });
}

/** The language report of a speech test is ready. Takes the place of the "speech test" notification. */
async function speechReportMade(report) {
    const speech = await speechTest();
    if (!speech || !report?.session) return;
    await testFinished({
        user: report.user?._id ?? report.user, person: report.for_self === "No" ? report.person?.name : null, what: "speech test",
        key: `test:${report.session}:${speech._id}`, link: { screen: "speech_report", id: report._id },
        body: "Your Language Assessment Report is ready.", replace: true,
    });
}

/** A PDF was downloaded in the app. `link` is the download link: browsers often load it twice. */
const pdfDownloaded = (user, report, link) => save([{
    user, type: "download", key: `pdf:${link}`, title: "Report downloaded",
    body: `${report.title || "Your report"} (${report.report_no}) was downloaded as a PDF. You can open it again in Speech & Language Reports.`,
    link: { screen: "speech_report", id: report._id },
}]);

/* ------------------------------------------------------------------ written by an admin */

const AUDIENCE = { users: IS_USER, therapists: IS_THERAPIST, everyone: { $or: [IS_USER, IS_THERAPIST] } };
const audienceFilter = (audience, ids) => (audience === "selected" ? { $and: [{ _id: { $in: ids } }, AUDIENCE.everyone] } : AUDIENCE[audience]);
const countAudience = (audience, ids = []) => User.countDocuments(audienceFilter(audience, ids));

/** Gives every receiver a copy. Can be repeated: nobody gets it twice. */
async function deliver(message) {
    const doc = (id) => ({ user: id, type: "custom", title: message.title, body: message.body, message: message._id, key: `message:${message._id}` });
    let part = [];
    const cursor = User.find(audienceFilter(message.audience, message.receivers)).select("_id").lean().cursor();
    for await (const u of cursor) {
        part.push(doc(u._id));
        if (part.length === 500) { await save(part); part = []; }
    }
    await save(part);
    const total = await Notification.countDocuments({ message: message._id });
    return NotificationMessage.findByIdAndUpdate(message._id, { $set: { total, done: true } }, { new: true });
}

const isId = (v) => typeof v === "string" && mongoose.isValidObjectId(v) && v.length === 24;

module.exports = { STAFF, later, save, accountCreated, firstLogin, hearingTestSaved, answerSaved, speechReportMade, pdfDownloaded, countAudience, deliver, isId };
