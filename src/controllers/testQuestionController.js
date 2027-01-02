const { default: mongoose } = require('mongoose');
const GroupQuestionAttempts = require('../models/GroupQuestionAttempts');
const MedicalTest = require('../models/MedicalTest');
const Product = require('../models/Product');
const Setting = require('../models/Setting');
const TestAttempt = require('../models/TestAttempt');
const TestQuestion = require('../models/TestQuestion');
const UserTest = require('../models/UserTest');
const { remember } = require('../utils/memoCache');
const { computeReport, saveFilters } = require('../services/testReport');

// CREATE
const TEST_FOR = ['All', 'Adult', 'Children'];
const isObjId = (v) => require("mongoose").Types.ObjectId.isValid(v);

/** Validates & normalises a question body. Options: either option_key (form key -> options from settings) or manual options. */
function questionData(body) {
    const question = String(body.question ?? '').trim();
    if (question.length < 3) return { error: "Question is required" };
    if (!isObjId(body.test_name)) return { error: "Select the test this question belongs to" };
    const test_for = TEST_FOR.includes(body.test_for) ? body.test_for : 'All';
    const option_key = body.option_key && isObjId(body.option_key) ? body.option_key : null;
    const raw = Array.isArray(body.options) ? body.options : [];
    const options = raw
        .map((o) => (typeof o === 'string' ? o : o?.option))
        .map((o) => String(o ?? '').trim())
        .filter(Boolean)
        .slice(0, 30)
        .map((option) => ({ option: option.slice(0, 300) }));
    if (!option_key && options.length < 2) return { error: "Add at least two options, or pick a form key to load options from" };
    return { data: { question: question.slice(0, 1000), test_name: body.test_name, test_for, option_key, options: option_key ? [] : options } };
}

exports.createTestQuestion = async (req, res) => {
    try {
        const { error, data } = questionData(req.body);
        if (error) return res.status(400).json({ success: 0, message: error, data: null });
        const saved = await TestQuestion.create(data);
        return res.status(201).json({ success: 1, data: saved, message: "Question saved successfully" });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
};

// READ ALL  (page/perPage optional – without them the full list is returned as before)
// Fast path: plain objects, only the needed fields, ONE settings query for all form-key options, 5-min cache
// (cleared automatically when a question, setting or form key changes).
exports.getAllTestQuestions = async (req, res) => {
    try {
        const { id, test_name, test_for, keyword } = req.query;
        const fdata = {};
        if (id) {
            if (!isObjId(id)) return res.status(400).json({ success: 0, message: "Invalid id", data: [] });
            fdata['_id'] = id;
        }
        if (test_name) {
            if (!isObjId(test_name)) return res.status(400).json({ success: 0, message: "Invalid test", data: [] });
            fdata['test_name'] = test_name;
        }
        if (test_for && TEST_FOR.includes(test_for)) fdata['test_for'] = test_for;
        if (keyword) fdata['question'] = { $regex: String(keyword).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 100), $options: 'i' };

        const paged = req.query.page !== undefined || req.query.perPage !== undefined;
        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const perPage = paged ? Math.min(Math.max(parseInt(req.query.perPage, 10) || 10, 1), 200) : 0;

        const cacheKey = JSON.stringify({ fdata, page, perPage });
        const out = await remember("questions", cacheKey, 5 * 60 * 1000, async () => {
            let query = TestQuestion.find(fdata)
                .populate('test_name', 'title type media_value slug')
                .populate('option_key', 'key label type form')
                .sort({ createdAt: 1 })
                .lean();
            if (paged) query = query.skip((page - 1) * perPage).limit(perPage);
            const [questions, totalDocs] = await Promise.all([query, paged ? TestQuestion.countDocuments(fdata) : Promise.resolve(null)]);

            // all form-key options in one query
            const keys = [...new Set(questions.map((q) => q.option_key?.key).filter(Boolean))];
            const byKey = new Map();
            if (keys.length) {
                const settings = await Setting.find({ type: { $in: keys } }).select('type media_value').sort({ createdAt: 1 }).lean();
                for (const st of settings) (byKey.get(st.type) || byKey.set(st.type, []).get(st.type)).push(st.media_value);
            }
            const data = questions.map((q) => (q.option_key ? { ...q, options: byKey.get(q.option_key.key) || [] } : q));
            const total = totalDocs ?? questions.length;
            return {
                data,
                pagination: { page, perPage: perPage || total, totalDocs: total, totalPages: paged ? Math.max(Math.ceil(total / perPage), 1) : 1 },
            };
        });
        return res.status(200).json({ data: out.data, message: "list of questions", success: 1, pagination: out.pagination });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: [] });
    }
};

// READ ONE
exports.getTestQuestionById = async (req, res) => {
    try {
        if (!isObjId(req.params.id)) return res.status(400).json({ message: "Invalid id" });
        const question = await TestQuestion.findById(req.params.id);
        if (!question) return res.status(404).json({ message: "Not found" });
        res.status(200).json(question);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Internal server error" });
    }
};

// UPDATE
exports.updateTestQuestion = async (req, res) => {
    try {
        if (!isObjId(req.params.id)) return res.status(400).json({ success: 0, message: "Invalid id", data: null });
        const { error, data } = questionData(req.body);
        if (error) return res.status(400).json({ success: 0, message: error, data: null });
        const updated = await TestQuestion.findByIdAndUpdate(req.params.id, { $set: data }, { new: true, runValidators: true });
        if (!updated) return res.status(404).json({ success: 0, message: "Not found", data: null });
        return res.status(200).json({ data: updated, success: 1, message: "Question updated successfully" });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
};

// DELETE
exports.deleteTestQuestion = async (req, res) => {
    try {
        if (!isObjId(req.params.id)) return res.status(400).json({ success: 0, message: "Invalid id", data: null });
        const deleted = await TestQuestion.findByIdAndDelete(req.params.id);
        if (!deleted) return res.status(404).json({ success: 0, message: "Not found", data: null });
        return res.status(200).json({ message: "Question deleted successfully", success: 1, data: null });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
};
/**
 * GET /user/sessions?user_id=  – test sessions of a user (users: their own; doctors: their patients only)
 */
exports.user_sessions = async (req, res) => {
    try {
        let userId = req.query.user_id ? String(req.query.user_id) : null;
        if (req.user.role === "User") userId = req.user._id; // users only see their own sessions
        if (req.user.role === "Doctor") {
            const Booking = require("../models/Booking");
            const isMyPatient = userId && await Booking.exists({ doctor: req.user._id, user: userId });
            if (!isMyPatient) return res.status(403).json({ success: 0, message: "Not your patient", data: [] });
        }
        if (!userId) return res.status(400).json({ success: 0, message: "user_id is required", data: [] });
        const sessions = await UserTest.find({ user: userId }).sort({ createdAt: -1 });
        return res.status(200).json({
            success: 1,
            message: "List of user test sessions",
            data: sessions
        });
    }
    catch (err) {
        console.error("user_sessions ERROR:", err);
        return res.status(500).json({ success: 0, message: "Server error" });
    }
};

const FILTER_TEST_ID = "68d27b4b8d7d13e9544f6d10"; // product-suggestion filter questions
const WANTED_FILTER_KEYS = ["ha_style", "noiseCancellation", "price_range", "technology_level", "wind_noise"];
// used when the filter questions are not set up; the options are the settings of the same type
const DEFAULT_FILTERS = [
    ["price_range", "Price per hearing aid"], ["brand", "Brand"], ["ha_style", "Hearing aid style"], ["technology_level", "Technology level"], ["rechargeable", "Rechargeable"],
].map(([key, question]) => ({ question, option_key: { key } }));
const FILTER_TITLES = { price_range: "Price range", ha_style: "Hearing Aid Style", noiseCancellation: "Noise Cancellation" };

/**
 * GET /test-question/filter?session_id=
 * With a session: refreshes the session's report filters (written only when they changed), then returns the
 * filter questions with the user's selections. All option lists come from ONE settings query.
 */
exports.product_suggestion_filter_question = async (req, res) => {
    try {
        const session_id = req.query.session_id;
        let userTest = null;
        let sessionFilters = [];
        let hhie, recommendation;

        const questionsP = remember("questions", "filter-questions", 5 * 60 * 1000, () =>
            TestQuestion.find({ test_name: FILTER_TEST_ID }).populate("option_key", "key").sort({ createdAt: 1 }).lean());

        if (session_id) {
            if (!isObjId(session_id)) return res.status(400).json({ success: 0, message: "Invalid session_id" });
            const exists = await UserTest.exists({ _id: session_id });
            if (!exists) return res.status(404).json({ success: 0, message: "No test session found" });
            const report = await computeReport(session_id);
            hhie = report.hhie;
            recommendation = report.recommendation;
            userTest = await saveFilters(session_id, report.filters);
            sessionFilters = userTest?.filters || [];
        }

        const saved = await questionsP;
        const questions = saved.length ? saved : DEFAULT_FILTERS;
        const questionKeys = questions.map((q) => q.option_key?.key).filter(Boolean);
        const extraKeys = sessionFilters.map((f) => f.key_name).filter((k) => !questionKeys.includes(k));
        const allKeys = [...new Set([...questionKeys, ...extraKeys])];
        const settings = allKeys.length
            ? await remember("questions", `filter-settings:${allKeys.sort().join(",")}`, 5 * 60 * 1000, () =>
                Setting.find({ type: { $in: allKeys } }).sort({ createdAt: 1 }).lean())
            : [];
        const byKey = new Map();
        for (const st of settings) (byKey.get(st.type) || byKey.set(st.type, []).get(st.type)).push(st);
        if (byKey.has("brand")) {
            // only brands that have a product in the shop
            const brands = await remember("questions", "filter-brands", 60 * 1000, () => Product.distinct("variants.brand", { isActive: { $ne: false } }));
            const inShop = new Set(brands.map((b) => String(b).trim().toLowerCase()));
            byKey.set("brand", byKey.get("brand").filter((st) => inShop.has(String(st.media_value ?? "").trim().toLowerCase())));
        }
        byKey.get("price_range")?.sort((a, b) => parseInt(a.media_value, 10) - parseInt(b.media_value, 10));
        const selected = (key) => sessionFilters.find((f) => f.key_name === key)?.key_value ?? null;

        const formattedResp = questions.map((q) => {
            const key = q.option_key?.key;
            const values = key ? byKey.get(key) || [] : [];
            return { question: q.question, key, options: values.map((v) => v.media_value), user_selected_value: session_id && key ? selected(key) : null, filter_key: values };
        });
        // filters saved on the session that have no question get a simple one
        for (const key of extraKeys) {
            const values = byKey.get(key) || [];
            formattedResp.push({ question: key.split("_").join(" "), key, options: values.map((v) => v.media_value), user_selected_value: selected(key), filter_key: values });
        }

        const response = session_id
            ? formattedResp.filter((item) => WANTED_FILTER_KEYS.includes(item.key)).map((item) => ({ ...item, question: FILTER_TITLES[item.key] || item.question }))
            : formattedResp;

        return res.json({ success: 1, message: "List of filter questions", data: response, userTest, ...(session_id ? { hhie, recommendation } : {}) });
    } catch (err) {
        console.error("product_suggestion_filter_question ERROR:", err);
        return res.status(500).json({ success: 0, message: "Server error" });
    }
};
