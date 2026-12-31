/**
 * Who a test session belongs to.
 *   user    – the account the test was taken from
 *   patient – the person who was tested ("For others"); the account holder when empty
 * Sessions created before `patient` existed are linked through their ear test (MedicalTest.patient).
 */
const mongoose = require("mongoose");
const UserTest = require("../models/UserTest");
const MedicalTest = require("../models/MedicalTest");

const STAFF = ["Admin", "SubAdmin", "Employee"];
const same = (a, b) => !!a && !!b && String(a?._id ?? a) === String(b?._id ?? b);

/** Mongo filter: sessions taken by this user or taken for this user. */
async function sessionsOf(userId) {
    const id = new mongoose.Types.ObjectId(String(userId));
    const older = await MedicalTest.distinct("session_id", { patient: id, user: { $ne: id } });
    return { $or: [{ user: id }, { patient: id }, { _id: { $in: older } }] };
}

/** Adds `patient` and `for_self` to sessions (lean, with populated `user`). */
async function withPatients(sessions, fields = "name mobile") {
    const unknown = sessions.filter((s) => !s.patient && s.for_self !== "No").map((s) => s._id);
    const [older] = await Promise.all([
        unknown.length ? MedicalTest.find({ session_id: { $in: unknown }, for_self: "No", patient: { $ne: null } }).select("session_id patient").populate("patient", fields).lean() : [],
        UserTest.populate(sessions, { path: "patient", select: fields }),
    ]);
    const bySession = new Map(older.map((t) => [String(t.session_id), t.patient]));
    return sessions.map((s) => {
        const patient = s.patient || bySession.get(String(s._id)) || null;
        const other = patient ? !same(patient, s.user) : s.for_self === "No";
        // someone else without details (speech / vertigo "Other"): patient stays null
        return { ...s, patient: patient || (other ? null : s.user), for_self: other ? "No" : "Yes" };
    });
}

/** Staff, the account holder and the tested person may see a session. */
async function canSee(session, account) {
    if (STAFF.includes(account.role)) return true;
    if (same(session.user, account._id) || same(session.patient, account._id)) return true;
    return !!(await MedicalTest.exists({ session_id: session._id, patient: account._id }));
}

module.exports = { STAFF, same, sessionsOf, withPatients, canSee };
