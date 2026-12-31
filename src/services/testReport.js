/**
 * Test-session report: HHIE score + severity, hearing level per ear, hearing-aid category,
 * lifestyle group filters. Shared by GET /user/ear-medical-report and GET /test-question/filter.
 */
const mongoose = require("mongoose");
const TestQuestion = require("../models/TestQuestion");
const TestAttempt = require("../models/TestAttempt");
const GroupQuestionAttempts = require("../models/GroupQuestionAttempts");
const MedicalTest = require("../models/MedicalTest");
const UserTest = require("../models/UserTest");
const Setting = require("../models/Setting");
const UserOfflinePrescription = require("../models/UserOfflinePrescription");
const { mergePoints, earAverage } = require("./audiology");
const { forEar, recommend } = require("./recommendation");
const { remember } = require("../utils/memoCache");

const toObjectId = (v) => (mongoose.isValidObjectId(v) ? new mongoose.Types.ObjectId(String(v)) : v);

/* ------------------------------------------------------------------ HHIE */
/**
 * Severity bands (upper score of each band). HHIE-S: 10 questions, 0-40. Full HHIE: 25 questions, 0-100.
 * Any other length uses the HHIE-S bands scaled to its maximum.
 */
const HHIE_BANDS = {
    "HHIE-S": [{ upTo: 8, category: "No handicap" }, { upTo: 16, category: "Mild" }, { upTo: 24, category: "Moderate" }, { upTo: Infinity, category: "Severe" }],
    HHIE: [{ upTo: 16, category: "No handicap" }, { upTo: 30, category: "Mild" }, { upTo: 42, category: "Moderate" }, { upTo: Infinity, category: "Severe" }],
};
const LABEL = { "No handicap": "No hearing handicap", Mild: "Mild hearing handicap", Moderate: "Moderate hearing handicap", Severe: "Severe hearing handicap" };

/** No = 0, Sometimes = 2, Yes = 4 (case / spaces don't matter). null = not an HHIE answer. */
function answerScore(text) {
    const t = String(text ?? "").trim().toLowerCase();
    if (t === "yes") return 4;
    if (t === "sometimes") return 2;
    if (t === "no") return 0;
    return null;
}

/** The questionnaire the app asks as HHIE. Its title is "Audiology", so it can't be found by name. */
const APP_HHIE_TEST_ID = "6932d791891ce7df3a23789e";

/** The HHIE test (a Setting used as test_name). Override with HHIE_TEST_ID in .env. Cached 10 min. */
async function hhieTest() {
    return remember("questions", "hhie-test", 10 * 60 * 1000, async () => {
        for (const id of [process.env.HHIE_TEST_ID, APP_HHIE_TEST_ID]) {
            const t = id && mongoose.isValidObjectId(id) ? await Setting.findById(id).select("title").lean() : null;
            if (t) return { _id: t._id, title: t.title, total: await TestQuestion.countDocuments({ test_name: t._id }) };
        }
        const ids = await TestQuestion.distinct("test_name");
        const t = await Setting.findOne({ _id: { $in: ids }, title: { $regex: "hhie|handicap", $options: "i" } }).select("title").lean();
        if (!t) return null;
        return { _id: t._id, title: t.title, total: await TestQuestion.countDocuments({ test_name: t._id }) };
    });
}

/** Score -> category for a questionnaire with `total` questions. */
function hhieCategory(score, total) {
    const version = total <= 12 ? "HHIE-S" : total >= 20 ? "HHIE" : null;
    const max = total * 4;
    let bands = HHIE_BANDS[version];
    if (!bands) bands = HHIE_BANDS["HHIE-S"].map((b) => ({ ...b, upTo: (b.upTo / 40) * max })); // scaled
    const category = bands.find((b) => score <= b.upTo).category;
    return { version: version || "HHIE (custom length)", category, label: LABEL[category] };
}

/**
 * HHIE results for many sessions at once (one query). -> Map(sessionId -> result|null)
 * result: { score, max, answered, total_questions, complete, version, category, label }
 */
async function hhieForSessions(sessionIds) {
    const out = new Map(sessionIds.map((s) => [String(s), null]));
    if (!sessionIds.length) return out;
    const test = await hhieTest();
    const match = { session_id: { $in: sessionIds.map(toObjectId) }, ...(test ? { test_name: test._id } : {}) };
    const rows = await TestAttempt.aggregate([
        { $match: match },
        { $sort: { updatedAt: 1 } },
        // one answer per question (the latest)
        { $group: { _id: { s: "$session_id", q: "$question" }, answerText: { $last: "$answerText" }, score: { $last: "$score" } } },
        { $group: { _id: "$_id.s", answers: { $push: { answerText: "$answerText", score: "$score" } } } },
    ]);
    for (const r of rows) {
        const scored = r.answers.map((a) => answerScore(a.answerText) ?? (Number.isFinite(a.score) ? a.score : null)).filter((v) => v !== null);
        if (!scored.length) continue;
        const score = scored.reduce((x, y) => x + y, 0);
        const total = Math.max(test?.total || 0, scored.length);
        out.set(String(r._id), {
            score, max: total * 4, answered: scored.length, total_questions: total, complete: scored.length >= total,
            ...hhieCategory(score, total),
        });
    }
    return out;
}
const hhieForSession = async (sessionId) => (await hhieForSessions([sessionId])).get(String(sessionId));

/* ------------------------------------------------------------------ hearing level */
/** Degree and suitable styles of one level. The rules are in services/recommendation.js. */
const getHearingLossCategory = (db) => {
    const e = forEar(db);
    return e ? { degree: e.degree, ha_style: e.styles, ha_style_suggestion: e.fitting ?? "No hearing aid needed" } : NOT_TESTED;
};
const NOT_TESTED = { degree: "Not tested", ha_style: [], ha_style_suggestion: "Not specified" };

/** Per-ear level: in-app tone test first, then RT / LT of an uploaded report. */
function hearingLevels(tests, report) {
    let left = earAverage(mergePoints(...tests.map((t) => t.left_ear)));
    let right = earAverage(mergePoints(...tests.map((t) => t.right_ear)));
    let source = left !== null || right !== null ? "pta_test" : "none";
    if ((left === null || right === null) && report) {
        const overall = Number.isFinite(Number(report.hl_degree)) ? Number(report.hl_degree) : null;
        const rl = report.left_ear_db ?? overall;
        const rr = report.right_ear_db ?? overall;
        if (left === null && rl !== null && rl !== undefined) { left = Number(rl); source = source === "none" ? "uploaded_report" : "mixed"; }
        if (right === null && rr !== null && rr !== undefined) { right = Number(rr); source = source === "none" ? "uploaded_report" : "mixed"; }
    }
    const known = [left, right].filter((v) => v !== null);
    const average = known.length ? Math.round((known.reduce((x, y) => x + y, 0) / known.length) * 10) / 10 : 0;
    return { left, right, average, source, points: { left: mergePoints(...tests.map((t) => t.left_ear)), right: mergePoints(...tests.map((t) => t.right_ear)) } };
}

/* ------------------------------------------------------------------ lifestyle group */
const GROUP_FILTERS = {
    1: { technology_level: "Basic", noiseCancellation: "Minimal", price_range: "15000-70000", wind_noise: "Minimal", soft_hear_prescription: "Models" },
    2: { technology_level: "Advance", noiseCancellation: "Basic", price_range: "71000-150000", wind_noise: "Basic", soft_hear_prescription: "Features" },
    3: { technology_level: "Premium", noiseCancellation: "Medium", price_range: "151000-260000", wind_noise: "Medium", soft_hear_prescription: "Companies and warranty" },
    4: { technology_level: "World's Best", noiseCancellation: "Strong", price_range: "261000-450000", wind_noise: "Strong", soft_hear_prescription: "Pictures" },
};
/** Group number from the group setting: media_value ("2") or the title ("GROUP 2"). */
function groupNumberOf(groupDoc) {
    if (!groupDoc) return null;
    const n = Number(groupDoc.media_value);
    if (Number.isInteger(n) && GROUP_FILTERS[n]) return n;
    const m = groupDoc.title?.match(/GROUP\s*-?\s*(\d)/i);
    return m ? Number(m[1]) : null;
}

/* ------------------------------------------------------------------ report */
/** Full years, null when the date is missing or impossible. */
function ageOf(dob) {
    if (!dob) return null;
    const d = new Date(dob);
    const now = new Date();
    let age = now.getFullYear() - d.getFullYear();
    if (now < new Date(now.getFullYear(), d.getMonth(), d.getDate())) age--;
    return age >= 0 && age < 120 ? age : null;
}

/** Everything about a session, read with parallel queries. */
async function computeReport(sessionId) {
    const sid = toObjectId(sessionId);
    const [hhie, groupAttempt, tests, report, session] = await Promise.all([
        hhieForSession(sessionId),
        GroupQuestionAttempts.findOne({ session_id: sid }).sort({ updatedAt: -1 }).populate("group", "title media_value").lean(),
        MedicalTest.find({ session_id: sid }).sort({ createdAt: 1 }).select("left_ear right_ear").lean(),
        UserOfflinePrescription.findOne({ session_id: sid }).sort({ createdAt: -1 }).select("hl_degree left_ear_db right_ear_db").lean(),
        UserTest.findOne({ _id: sid }).select("user patient for_self").populate("user patient", "dob").lean(),
    ]);
    const levels = hearingLevels(tests, report);
    const hearingCategory = levels.source === "none" ? NOT_TESTED : getHearingLossCategory(levels.average);
    const person = session?.patient ?? (session?.for_self === "No" ? null : session?.user);
    const recommendation = recommend({
        left: { db: levels.left, points: levels.points.left },
        right: { db: levels.right, points: levels.points.right },
        hhie,
        age: ageOf(person?.dob),
    });
    const groupDoc = groupAttempt?.group || null;
    const groupNumber = groupNumberOf(groupDoc);
    const groupFilters = groupNumber ? GROUP_FILTERS[groupNumber] || {} : {};
    const handicapScore = hhie?.score ?? 0;

    const filters = [
        { key_name: "degree", key_value: hearingCategory.degree },
        { key_name: "ha_style", key_value: recommendation.styles },
        { key_name: "ha_style_suggestion", key_value: recommendation.fitting ?? (recommendation.tested ? "No hearing aid needed" : "Not specified") },
        { key_name: "average_decibel", key_value: levels.average },
        { key_name: "handicap_score", key_value: handicapScore },
        { key_name: "hhie_category", key_value: hhie?.category ?? "Not answered" },
        { key_name: "lifestyle_group", key_value: groupDoc ? groupDoc.title : "NA" },
        ...Object.entries(groupFilters).map(([key_name, key_value]) => ({ key_name, key_value })),
    ];
    const pr = groupFilters.price_range;
    if (typeof pr === "string" && pr.includes("-")) {
        const [min, max] = pr.split("-").map((x) => parseInt(x.trim(), 10));
        if (!Number.isNaN(min) && !Number.isNaN(max)) filters.push({ key_name: "min_price", key_value: min }, { key_name: "max_price", key_value: max });
    }

    return {
        handicapScore,
        hhie,
        averageDecibal: levels.average,
        hearingSource: levels.source,
        hearingCategory,
        recommendation: {
            ...recommendation,
            group: groupDoc ? groupDoc.title : null,
            technology_level: groupFilters.technology_level ?? null,
            noiseCancellation: groupFilters.noiseCancellation ?? null,
            wind_noise: groupFilters.wind_noise ?? null,
            price_range: groupFilters.price_range ?? null,
        },
        separate_category: {
            leftEar: { averageDecibal: levels.left ?? 0, available: levels.left !== null, category: levels.left !== null ? getHearingLossCategory(levels.left) : NOT_TESTED },
            rightEar: { averageDecibal: levels.right ?? 0, available: levels.right !== null, category: levels.right !== null ? getHearingLossCategory(levels.right) : NOT_TESTED },
        },
        lifestyleGroup: groupDoc ? groupDoc.title : "NA",
        groupFilters,
        filters,
    };
}

/**
 * Save the computed filters on the session (UserTest with _id = session id).
 * Writes only when something changed. Returns the session (lean) or null.
 */
async function saveFilters(sessionId, filters, userId) {
    let doc = mongoose.isValidObjectId(sessionId) ? await UserTest.findById(sessionId) : null;
    if (!doc) doc = await UserTest.findOne({ session_id: String(sessionId), ...(userId ? { user: userId } : {}) });
    if (!doc) return null;
    let changed = false;
    for (const f of filters) {
        const i = doc.filters.findIndex((x) => x.key_name === f.key_name);
        if (i === -1) { doc.filters.push(f); changed = true; }
        else if (JSON.stringify(doc.filters[i].key_value) !== JSON.stringify(f.key_value)) { doc.filters[i].key_value = f.key_value; changed = true; }
    }
    if (changed) { doc.markModified("filters"); await doc.save(); }
    return doc.toObject();
}

module.exports = { HHIE_BANDS, answerScore, hhieTest, hhieCategory, hhieForSessions, hhieForSession, getHearingLossCategory, computeReport, saveFilters };
