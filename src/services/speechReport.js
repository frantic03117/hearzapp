/**
 * Language Assessment Report made from the speech questionnaire of the app.
 *
 * SCREENING RULES – have them approved by a speech-language therapist before changing anything:
 *   every question asks about a difficulty, so "Yes" is a finding.
 *   In a section of 3 questions: 0 Yes = No concern, 1 = Mild, 2 = Moderate, 3 = Severe.
 *   Longer sections use the same thirds; shorter ones count as 3, so two answers can't give "Severe".
 *   Nothing answered = Not assessed.
 */
const mongoose = require("mongoose");
const Setting = require("../models/Setting");
const TestQuestion = require("../models/TestQuestion");
const TestAttempt = require("../models/TestAttempt");
const UserTest = require("../models/UserTest");
const SpeechReport = require("../models/SpeechReport");
const { withPatients } = require("./sessions");
const { remember } = require("../utils/memoCache");

/** Order and wording of the report. */
const SECTIONS = {
    understanding: {
        title: "Understanding language",
        advice: "Use short, clear sentences and give one instruction at a time. A full language assessment is advised.",
        words: /understanding instructions|understand(ing)? questions|follow or respond|conversation/i,
    },
    expression: {
        title: "Speaking and using words",
        advice: "Name things and describe daily activities together, and give enough time to answer.",
        words: /fewer words|shorter sentences|right words|organi[sz]ing thoughts/i,
    },
    speech_sounds: {
        title: "Speech sounds and clarity",
        advice: "An articulation assessment is advised. Repeat words correctly in a calm way instead of correcting.",
        words: /difficult to understand|certain sounds|unclear|slurred/i,
    },
    fluency: {
        title: "Fluency",
        advice: "Speak slowly, don't finish sentences for the person, and give time without interrupting. A fluency assessment is advised.",
        words: /repeat sounds|pauses|blocks|avoid speaking|stutter|stammer/i,
    },
    voice: {
        title: "Voice",
        advice: "Drink enough water, avoid shouting and rest the voice. See an ENT doctor if the voice stays hoarse for more than 3 weeks.",
        words: /\bvoice\b/i,
    },
    social: {
        title: "Social communication",
        advice: "Talk face to face and take turns in play and conversation. A developmental assessment is advised.",
        words: /eye contact|responding to their name|repetitive behavio|social interaction/i,
    },
    swallowing: {
        title: "Swallowing and feeding",
        advice: "See a doctor soon about swallowing. Until then, sit upright and take small bites and sips. Get medical help at once for choking or trouble breathing.",
        words: /cough|choke|swallow|drool|feeding/i,
    },
    development: {
        title: "Early development",
        advice: "Discuss the development milestones with a child specialist.",
        words: /18 months|motor milestones|crawling/i,
    },
};

/** The questionnaire of today. Reworded or new questions are matched by `words`. */
const KNOWN = Object.fromEntries(Object.entries({
    speech_sounds: ["6932e0d0b0e64ec94762b7c3", "6932e0dfb0e64ec94762b7d7", "6932e0f0b0e64ec94762b7ef"],
    understanding: ["6932e109b0e64ec94762b80b", "6932e142b0e64ec94762b877"],
    expression: ["6932e11fb0e64ec94762b82b", "6932e132b0e64ec94762b84f"],
    fluency: ["6932e151b0e64ec94762b8a3", "6932e161b0e64ec94762b8d3", "6932e170b0e64ec94762b907"],
    voice: ["6932e17fb0e64ec94762b93f", "6932e18db0e64ec94762b97b", "6932e19eb0e64ec94762b9bb"],
    swallowing: ["6932e1adb0e64ec94762b9ff", "6932e1bdb0e64ec94762ba47", "6932e1ccb0e64ec94762ba93"],
    social: ["6932e1eeb0e64ec94762bb37", "6932e1feb0e64ec94762bb8f"],
    development: ["6932e1e0b0e64ec94762bae3", "6932e20db0e64ec94762bbeb"],
}).flatMap(([key, ids]) => ids.map((id) => [id, key])));

function sectionOf(questionId, text) {
    const known = KNOWN[String(questionId)];
    if (known) return known;
    // swallowing first: "loses voice while swallowing" is about swallowing
    const order = ["swallowing", "development", "social", "fluency", "voice", "speech_sounds", "expression", "understanding"];
    return order.find((k) => SECTIONS[k].words.test(text || "")) ?? null;
}

const isYes = (t) => ["yes", "sometimes"].includes(String(t ?? "").trim().toLowerCase());

function severityOf(yes, answered, questions) {
    if (!answered) return "Not assessed";
    if (!yes) return "No concern";
    const share = yes / Math.max(questions, 3);
    return share <= 1 / 3 ? "Mild" : share <= 2 / 3 ? "Moderate" : "Severe";
}

/** The speech questionnaire of the app. Override with SPEECH_TEST_ID in .env. Cached 10 min. */
const APP_SPEECH_TEST_ID = "6932d799891ce7df3a2378a2";
async function speechTest() {
    return remember("questions", "speech-test", 10 * 60 * 1000, async () => {
        for (const id of [process.env.SPEECH_TEST_ID, APP_SPEECH_TEST_ID]) {
            const t = id && mongoose.isValidObjectId(id) ? await Setting.findById(id).select("title").lean() : null;
            if (!t) continue;
            const questions = await TestQuestion.find({ test_name: t._id }).select("question").lean();
            const inSection = {};
            for (const q of questions) {
                const k = sectionOf(q._id, q.question);
                if (k) inSection[k] = (inSection[k] || 0) + 1;
            }
            return { _id: t._id, title: t.title, total: questions.length, inSection };
        }
        return null;
    });
}

/** Answers [{ question, text, answer }] -> sections, impression and advice. */
function assess(answers, test) {
    const found = Object.fromEntries(Object.keys(SECTIONS).map((k) => [k, { answered: 0, findings: [] }]));
    for (const a of answers) {
        const k = sectionOf(a.question, a.text);
        if (!k) continue;
        found[k].answered++;
        if (isYes(a.answer)) found[k].findings.push(String(a.text || "").replace(/\s+/g, " ").trim());
    }
    const sections = Object.entries(found).map(([key, f]) => {
        const severity = severityOf(f.findings.length, f.answered, Math.max(test?.inSection?.[key] || 0, f.answered));
        return { key, severity, screening: severity, findings: f.findings, answered: f.answered, note: "" };
    });
    const concerns = sections.filter((s) => s.findings.length);
    const missing = sections.filter((s) => !s.answered);
    const diagnosis = [
        concerns.length
            ? `The answers point to a possible difficulty with: ${concerns.map((s) => `${SECTIONS[s.key].title.toLowerCase()} (${s.severity.toLowerCase()})`).join(", ")}.`
            : "The answers do not point to a speech or language difficulty.",
        missing.length ? `Not answered: ${missing.map((s) => SECTIONS[s.key].title.toLowerCase()).join(", ")}.` : "",
    ].filter(Boolean).join(" ");
    // swallowing can be urgent, so its advice comes first
    const advice = [...concerns].sort((a, b) => (b.key === "swallowing") - (a.key === "swallowing")).map((s) => SECTIONS[s.key].advice);
    advice.push(concerns.length ? "Book an appointment with a speech therapist to confirm these results." : "Repeat the test if you notice a change in speech, language or swallowing.");
    return { sections, diagnosis, recommendations: advice.join("\n") };
}

const ageOf = (dob) => {
    if (!dob) return null;
    const years = Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 86400000));
    return years >= 0 && years < 120 ? years : null;
};
const personOf = (u) => ({ name: u?.name || "", age: ageOf(u?.dob), gender: u?.gender || "" });

/**
 * Makes (or refreshes) the automatic report of a test session.
 * A report that a therapist has saved is never changed. Returns null when nothing was answered.
 */
async function fromSession(sessionId, person = {}) {
    const test = await speechTest();
    if (!test) return null;
    const existing = await SpeechReport.findOne({ session: sessionId, source: "auto" });
    if (existing && (existing.status === "reviewed" || existing.is_deleted)) return existing;
    const [found, attempts] = await Promise.all([
        UserTest.findById(sessionId).populate("user", "name dob gender").lean(),
        TestAttempt.find({ session_id: sessionId, test_name: test._id }).sort({ updatedAt: 1 }).populate("question", "question").lean(),
    ]);
    if (!found?.user || !attempts.length) return null;
    const [session] = await withPatients([found], "name dob gender");

    // one answer per question (the latest)
    const answers = new Map();
    for (const a of attempts) {
        const id = String(a.question?._id ?? a.question);
        answers.set(id, { question: id, text: a.question_text ?? a.question?.question, answer: a.answerText });
    }
    const known = personOf(session.patient);
    const set = {
        ...assess([...answers.values()], test),
        questions: Math.max(test.total, answers.size),
        answered: answers.size,
        report_date: attempts[attempts.length - 1].updatedAt,
        test_used: "SoftHear speech and language questionnaire",
        person: {
            name: known.name || person.name || existing?.person?.name || "",
            age: known.age ?? person.age ?? existing?.person?.age ?? null,
            gender: known.gender || existing?.person?.gender || "",
        },
    };
    const onInsert = {
        type: "language", source: "auto", status: "screening", title: "Language Assessment Report",
        user: session.user._id, patient: session.patient?._id ?? null, for_self: session.for_self,
    };
    // the status is part of the filter: a review saved meanwhile is not overwritten
    const save = () => SpeechReport.findOneAndUpdate(
        { session: sessionId, source: "auto", status: "screening" }, { $set: set, $setOnInsert: onInsert },
        { new: true, upsert: true, setDefaultsOnInsert: true },
    );
    try {
        return await save();
    } catch (err) {
        if (err.code !== 11000) throw err;
        return SpeechReport.findOne({ session: sessionId, source: "auto" }); // made by a parallel request
    }
}

/**
 * Makes reports for finished tests that have none: tests from before this feature, from older app
 * versions, or when the app was closed at the end. Unfinished tests are used after 30 minutes.
 */
let lastFullRun = 0;
async function addMissing(users) {
    if (!users) {
        if (Date.now() - lastFullRun < 60 * 1000) return;
        lastFullRun = Date.now();
    }
    try {
        const test = await speechTest();
        if (!test) return;
        const rows = await TestAttempt.aggregate([
            { $match: { test_name: test._id, ...(users ? { user: { $in: users.map((u) => new mongoose.Types.ObjectId(String(u))) } } : {}) } },
            { $group: { _id: "$session_id", n: { $sum: 1 }, last: { $max: "$updatedAt" } } },
        ]);
        const done = rows.filter((r) => r.n >= test.total || Date.now() - new Date(r.last) > 30 * 60 * 1000).map((r) => r._id);
        if (!done.length) return;
        const have = new Set((await SpeechReport.distinct("session", { session: { $in: done }, source: "auto" })).map(String));
        for (const id of done.filter((x) => !have.has(String(x))).slice(0, 300)) await fromSession(id);
    } catch (err) {
        console.error("Speech reports could not be added:", err); // the list still opens
    }
}

module.exports = { SECTIONS, assess, sectionOf, severityOf, speechTest, fromSession, addMissing, personOf };
