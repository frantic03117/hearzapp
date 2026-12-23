/**
 * Admin: every questionnaire response, grouped by test session (UserTest) and user.
 *   GET /test-attempt/responses            list of sessions with answers (paginated, filters)
 *   GET /test-attempt/responses/export     every answer as Excel rows
 *   GET /test-attempt/responses/:id        one session: all tests with question + answer, HHIE, group, filters, hearing levels
 */
const mongoose = require("mongoose");
const moment = require("moment-timezone");
const XLSX = require("xlsx");
const User = require("../models/User");
const UserTest = require("../models/UserTest");
const TestAttempt = require("../models/TestAttempt");
const GroupQuestionAttempts = require("../models/GroupQuestionAttempts");
const MedicalTest = require("../models/MedicalTest");
const UserOfflinePrescription = require("../models/UserOfflinePrescription");
const SuggestionQuestionAttempt = require("../models/SuggestionQuestionAttempt");
const Setting = require("../models/Setting");
const { hhieForSessions, computeReport } = require("../services/testReport");
const { ok, fail, serverError, getPaging, buildPagination, escapeRegex } = require("../utils/response");

const TZ = "Asia/Kolkata";
const isId = (v) => mongoose.Types.ObjectId.isValid(v);
const USER_FIELDS = "name mobile email gender dob custom_request_id profile_image";
const fmt = (d) => (d ? moment(d).tz(TZ).format("DD-MM-YYYY hh:mm A") : "");

/** Session ids that have at least one questionnaire answer / group / ear test / report. */
async function activeSessionIds(match = {}) {
    const [a, g, m, r] = await Promise.all([
        TestAttempt.distinct("session_id", match),
        GroupQuestionAttempts.distinct("session_id", match),
        MedicalTest.distinct("session_id", match),
        UserOfflinePrescription.distinct("session_id", match),
    ]);
    return [...new Set([...a, ...g, ...m, ...r].filter(Boolean).map(String))].map((x) => new mongoose.Types.ObjectId(x));
}

/** Filters shared by the list and the export. */
async function sessionFilter(q) {
    const f = {};
    if (q.user && isId(q.user)) f.user = new mongoose.Types.ObjectId(String(q.user));
    if (q.keyword) {
        const kw = escapeRegex(q.keyword);
        const users = await User.find({ $or: [{ name: { $regex: kw, $options: "i" } }, { mobile: { $regex: kw, $options: "i" } }, { custom_request_id: { $regex: kw, $options: "i" } }] })
            .select("_id").limit(500).lean();
        const or = [{ user: { $in: users.map((u) => u._id) } }, { session_id: { $regex: kw, $options: "i" } }];
        f.$or = or;
    }
    if (q.from || q.to) {
        f.createdAt = {};
        if (q.from && moment(q.from, "YYYY-MM-DD", true).isValid()) f.createdAt.$gte = moment.tz(q.from, TZ).startOf("day").toDate();
        if (q.to && moment(q.to, "YYYY-MM-DD", true).isValid()) f.createdAt.$lte = moment.tz(q.to, TZ).endOf("day").toDate();
        if (!Object.keys(f.createdAt).length) delete f.createdAt;
    }
    // only sessions where something was answered (empty "start test" sessions are skipped)
    const testMatch = q.test_name && isId(q.test_name) ? { test_name: new mongoose.Types.ObjectId(String(q.test_name)) } : null;
    f._id = { $in: testMatch ? await TestAttempt.distinct("session_id", testMatch) : await activeSessionIds() };
    return f;
}

/** Per-session counts for a page of sessions. */
async function summaries(sessionIds) {
    const [answers, groups, tests, reports, hhie] = await Promise.all([
        TestAttempt.aggregate([
            { $match: { session_id: { $in: sessionIds } } },
            { $group: { _id: { s: "$session_id", t: "$test_name" }, n: { $sum: 1 }, title: { $max: "$test_title" }, last: { $max: "$updatedAt" } } },
            { $lookup: { from: "settings", localField: "_id.t", foreignField: "_id", as: "test" } },
            { $group: { _id: "$_id.s", tests: { $push: { test_name: "$_id.t", title: { $ifNull: [{ $arrayElemAt: ["$test.title", 0] }, "$title"] }, answered: "$n" } }, total: { $sum: "$n" }, last: { $max: "$last" } } },
        ]),
        GroupQuestionAttempts.find({ session_id: { $in: sessionIds } }).populate("group", "title").populate("difficulty", "title").lean(),
        MedicalTest.distinct("session_id", { session_id: { $in: sessionIds }, $or: [{ "left_ear.0": { $exists: true } }, { "right_ear.0": { $exists: true } }] }),
        UserOfflinePrescription.distinct("session_id", { session_id: { $in: sessionIds } }),
        hhieForSessions(sessionIds),
    ]);
    const byId = (list) => new Map(list.map((x) => [String(x._id), x]));
    const a = byId(answers);
    const g = new Map(groups.map((x) => [String(x.session_id), x]));
    const t = new Set(tests.map(String));
    const r = new Set(reports.map(String));
    return (id) => {
        const k = String(id);
        return {
            tests: a.get(k)?.tests || [],
            total_answers: a.get(k)?.total || 0,
            last_answer_at: a.get(k)?.last || null,
            lifestyle_group: g.get(k)?.group?.title || null,
            difficulty: g.get(k)?.difficulty?.title || null,
            has_hearing_test: t.has(k),
            has_report: r.has(k),
            hhie: hhie.get(k) || null,
        };
    };
}

exports.list = async (req, res) => {
    try {
        const { page, perPage, skip } = getPaging(req.query, 25);
        const f = await sessionFilter(req.query);
        const [totalDocs, rows] = await Promise.all([
            UserTest.countDocuments(f),
            UserTest.find(f).populate("user", USER_FIELDS).sort({ updatedAt: -1 }).skip(skip).limit(perPage).lean(),
        ]);
        const sum = await summaries(rows.map((r) => r._id));
        const data = rows.map((r) => ({ _id: r._id, code: r.session_id, user: r.user, createdAt: r.createdAt, updatedAt: r.updatedAt, filters_count: (r.filters || []).length, ...sum(r._id) }));
        return ok(res, data, "Questionnaire responses", { pagination: buildPagination(page, perPage, totalDocs) });
    } catch (err) {
        return serverError(res, err);
    }
};

exports.detail = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isId(id)) return fail(res, "Invalid session id");
        const session = await UserTest.findById(id).populate("user", USER_FIELDS + " address").lean();
        if (!session) return fail(res, "Session not found", 404);
        const sid = session._id;

        const [attempts, group, report, uploads, suggestions] = await Promise.all([
            TestAttempt.find({ session_id: sid })
                .populate("question", "question options test_for")
                .populate("test_name", "title")
                .sort({ createdAt: 1 })
                .lean(),
            GroupQuestionAttempts.findOne({ session_id: sid }).sort({ updatedAt: -1 }).populate("group", "title media_value").populate("difficulty", "title").lean(),
            computeReport(sid),
            UserOfflinePrescription.find({ session_id: sid }).sort({ createdAt: -1 }).lean(),
            SuggestionQuestionAttempt.find({ user: session.user?._id, $or: [{ session_id: sid }, { session_id: null }] })
                .populate("question", "question step type options").sort({ updatedAt: 1 }).lean(),
        ]);

        // group answers by test, in question order
        const tests = new Map();
        for (const a of attempts) {
            const key = String(a.test_name?._id ?? a.test_name);
            if (!tests.has(key)) tests.set(key, { test_name: a.test_name?._id ?? a.test_name, title: a.test_name?.title ?? a.test_title ?? "Questionnaire", answers: [], score: 0 });
            const t = tests.get(key);
            t.answers.push({
                _id: a._id,
                question: a.question?.question ?? a.question_text ?? "(question deleted)",
                answer: a.answerText ?? "",
                score: a.score ?? null,
                answered_at: a.updatedAt,
            });
            t.score += Number(a.score) || 0;
        }

        // product-filter selections with readable labels
        const filters = session.filters || [];
        return ok(res, {
            _id: session._id,
            code: session.session_id,
            user: session.user,
            createdAt: session.createdAt,
            updatedAt: session.updatedAt,
            tests: [...tests.values()],
            hhie: report.hhie,
            lifestyle: group ? { group: group.group?.title ?? null, difficulty: group.difficulty?.title ?? null, answered_at: group.updatedAt } : null,
            hearing: {
                source: report.hearingSource,
                average: report.averageDecibal,
                category: report.hearingCategory?.degree,
                left: report.separate_category.leftEar,
                right: report.separate_category.rightEar,
            },
            uploads: uploads.map((u) => ({ _id: u._id, file: u.file, description: u.description, hl_degree: u.hl_degree, right_ear_db: u.right_ear_db ?? null, left_ear_db: u.left_ear_db ?? null, createdAt: u.createdAt })),
            filters: filters.map((x) => ({ key: x.key_name, value: x.key_value })),
            suggestions: suggestions.map((x) => ({ _id: x._id, question: x.question?.question ?? x.question_text ?? "(question deleted)", answer: x.answer, answered_at: x.updatedAt })),
        }, "Session responses");
    } catch (err) {
        return serverError(res, err);
    }
};

exports.exportXlsx = async (req, res) => {
    try {
        const f = await sessionFilter(req.query);
        const sessions = await UserTest.find(f).populate("user", USER_FIELDS).sort({ updatedAt: -1 }).limit(5000).lean();
        const ids = sessions.map((s) => s._id);
        const byId = new Map(sessions.map((s) => [String(s._id), s]));
        const [attempts, hhie] = await Promise.all([
            TestAttempt.find({ session_id: { $in: ids }, ...(req.query.test_name && isId(req.query.test_name) ? { test_name: req.query.test_name } : {}) })
                .populate("question", "question").populate("test_name", "title").sort({ session_id: 1, createdAt: 1 }).limit(100000).lean(),
            hhieForSessions(ids),
        ]);
        const rows = attempts.map((a, i) => {
            const s = byId.get(String(a.session_id));
            const h = hhie.get(String(a.session_id));
            return {
                "S.No": i + 1,
                "Session": s?.session_id || String(a.session_id),
                "Patient ID": s?.user?.custom_request_id || "",
                "Name": s?.user?.name || "",
                "Mobile": s?.user?.mobile || "",
                "Test": a.test_name?.title ?? a.test_title ?? "",
                "Question": a.question?.question ?? a.question_text ?? "",
                "Answer": a.answerText ?? "",
                "Score": a.score ?? "",
                "Answered on": fmt(a.updatedAt),
                "HHIE (session)": h ? `${h.score}/${h.max} ${h.category}` : "",
            };
        });
        const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: "No responses" }]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Responses");
        const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="questionnaire-responses-${moment().tz(TZ).format("YYYYMMDD-HHmm")}.xlsx"`);
        return res.send(buf);
    } catch (err) {
        return serverError(res, err);
    }
};

/** Test names (for the filter dropdown). */
exports.tests = async (req, res) => {
    try {
        const ids = await TestAttempt.distinct("test_name");
        const rows = await Setting.find({ _id: { $in: ids } }).select("title").sort({ title: 1 }).lean();
        return ok(res, rows, "Tests");
    } catch (err) {
        return serverError(res, err);
    }
};
