const { computeReport, saveFilters, answerScore } = require("../services/testReport");
const { STAFF, same, canSee } = require("../services/sessions");
const TestQuestion = require("../models/TestQuestion");
const TestAttempt = require("../models/TestAttempt");
const GroupQuestionAttempts = require("../models/GroupQuestionAttempts");
const MedicalTest = require("../models/MedicalTest");
const UserTest = require("../models/UserTest");
const N = require("../services/notifications");
const { default: mongoose } = require("mongoose");
const VariantKey = require("../models/VariantKey");
const Setting = require("../models/Setting");
exports.createOrUpdateAttempt = async (req, res) => {
    try {
        const { session_id, test_name, question, selectedOption } = req.body;
        if (!session_id || !mongoose.isValidObjectId(session_id)) {
            return res.status(400).json({ success: 0, message: "Session is required" })
        }
        const user = ["Admin", "SubAdmin"].includes(req.user.role) && req.body.user ? req.body.user : req.user._id;
        if (!test_name) return res.status(400).json({ data: null, success: 0, message: "test_name is required" });
        if (!question || !mongoose.isValidObjectId(question)) return res.status(400).json({ data: null, success: 0, message: "question is required" });
        if (!selectedOption) return res.status(400).json({ success: 0, message: "Selected Option is required" });
        const q = await TestQuestion.findById(question).populate("option_key", "key").populate("test_name", "title").lean();
        if (!q) return res.status(400).json({ success: 0, message: "Question not found" });
        if (String(q.test_name?._id ?? q.test_name) !== String(test_name)) {
            return res.status(400).json({ success: 0, message: "Question does not belong to this test_name" });
        }
        // only into one's own session
        const session = await UserTest.findById(session_id).select("user").lean();
        if (session && !STAFF.includes(req.user.role) && !same(session.user, req.user._id)) {
            return res.status(403).json({ success: 0, message: "This is not your test session" });
        }
        // the answer: one of the question's own options, or (form-key questions) a setting id / value
        let answerText = (q.options || []).find((o) => String(o._id) === String(selectedOption))?.option;
        if (answerText === undefined && q.option_key?.key) {
            const st = await Setting.findOne({
                type: q.option_key.key,
                $or: [...(mongoose.isValidObjectId(selectedOption) ? [{ _id: selectedOption }] : []), { media_value: String(selectedOption) }, { title: String(selectedOption) }],
            }).select("media_value title").lean();
            answerText = st ? (st.media_value ?? st.title) : undefined;
        }
        if (answerText === undefined) return res.status(400).json({ success: 0, message: "Selected option is not an option of this question" });
        // HHIE scoring: No = 0, Sometimes = 2, Yes = 4
        const score = answerScore(answerText) ?? 0;

        const attempt = await TestAttempt.findOneAndUpdate(
            { session_id, test_name, user, question },
            { $set: { selectedOption: mongoose.isValidObjectId(selectedOption) ? selectedOption : null, answerText, isCorrect: null, score, question_text: q.question, test_title: q.test_name?.title ?? null } },
            { new: true, upsert: true, setDefaultsOnInsert: true, includeResultMetadata: true },
        );
        const created = !attempt.lastErrorObject?.updatedExisting;
        if (created) N.later(() => N.answerSaved({ session_id, test_name, user }));
        return res.status(created ? 201 : 200).json({ message: created ? "Answer saved" : "Answer updated", data: attempt.value, success: 1 });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: 0, message: "Server error" });
    }
};

exports.getAttempts = async (req, res) => {
    try {
        const {
            id,
            test_name,
            question,
            user,
            page = 1,
            perPage = 10,
            sortBy = "createdAt",   // default sorting field
            sortOrder = "desc"      // "asc" or "desc"
        } = req.query;

        // Build filter object
        let filter = {};
        if (id) filter._id = id;
        if (test_name) filter.test_name = test_name;
        if (question) filter.question = question;
        if (user) filter.user = String(user);
        if (req.user.role === "User") filter.user = req.user._id; // users only see their own attempts
        if (req.user.role === "Doctor") {
            // doctors: only their own patients
            const Booking = require("../models/Booking");
            if (!filter.user || !(await Booking.exists({ doctor: req.user._id, user: filter.user }))) {
                return res.status(403).json({ success: 0, message: "Choose one of your patients", data: [] });
            }
        }

        // Build sorting object
        let sort = {};
        sort[["createdAt", "updatedAt", "score"].includes(sortBy) ? sortBy : "createdAt"] = sortOrder === "asc" ? 1 : -1;

        // Pagination
        const skip = (parseInt(page) - 1) * parseInt(perPage);
        const limit = parseInt(perPage);

        // Query
        // await TestAttempt.deleteMany({})
        const attempts = await TestAttempt.find(filter)
            .populate("test_name")
            .populate("user", "name email mobile gender dob profile_image custom_request_id")
            .populate("question")
            .sort(sort)
            .skip(skip)
            .limit(limit);

        // Total count (without pagination)
        const total = await TestAttempt.countDocuments(filter);

        res.json({
            success: 1,
            total,
            page: parseInt(page),
            perPage: parseInt(perPage),
            totalPages: Math.ceil(total / perPage),
            data: attempts
        });

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};


// Update attempt (e.g. change answers before finish)
exports.updateAttempt = async (req, res) => {
    try {
        const attempt = await TestAttempt.findByIdAndUpdate(
            req.params.id,
            req.body,
            { new: true }
        );
        if (!attempt) return res.status(404).json({ error: "Attempt not found" });
        res.json({ data: attempt, success: 1, message: "Uppated Test" });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
};

exports.deleteAttempt = async (req, res) => {
    try {
        const attempt = await TestAttempt.findById(req.params.id);
        if (!attempt) {
            return res.status(404).json({ error: "Attempt not found" });
        }

        // Check ownership
        if (attempt.user.toString() !== req.user._id.toString()) {
            return res.status(403).json({ error: "You are not allowed to delete this attempt" });
        }

        await attempt.deleteOne();
        res.json({ message: "Attempt deleted successfully", success: 1 });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

exports.save_group_question_answer = async (req, res) => {
    try {
        const { session_id, group } = req.body;
        if (!group) {
            return res.status(400).json({
                success: 0,
                message: "Group is required"
            });
        }

        const existingAttempt = await GroupQuestionAttempts.findOne({
            user: req.user._id,

            session_id

        });
        if (existingAttempt) {
            await GroupQuestionAttempts.findByIdAndUpdate(existingAttempt._id, { group });
            return res.status(200).json({
                success: 1,
                message: "Previous attempt updated successfully"
            });
        } else {
            const newAttempt = await GroupQuestionAttempts.create({
                user: req.user._id,
                group,
                session_id
            });
            return res.status(200).json({
                success: 1,
                message: "Attempt saved successfully",
                data: newAttempt
            });
        }

    } catch (err) {
        res.status(500).json({
            success: 0,
            message: err.message
        });
    }
};

exports.fetch_group_question_answer = async (req, res) => {
    try {
        const { user, group, difficulty } = req.query;
        const fdata = {};
        // users only see their own answers; staff can choose a user
        if (["Admin", "SubAdmin"].includes(req.user.role)) {
            if (user) fdata['user'] = String(user)
        } else {
            fdata['user'] = req.user._id
        }
        if (group) {
            fdata['group'] = group
        }
        if (difficulty) {
            fdata['difficulty'] = difficulty
        }
        const resp = await GroupQuestionAttempts.find(fdata).populate([
            {
                path: "group"
            },
            {
                path: "difficulty"
            }
        ])
        return res.json({ success: 1, data: resp, message: "group difficulty" })
    } catch (err) {
        res.status(500).json({
            success: 0,
            message: err.message
        });
    }
}

/**
 * GET /user/ear-medical-report?session_id=
 * HHIE score + severity, hearing level per ear, hearing-aid category and lifestyle filters.
 * The filters are saved on the session (only when they changed).
 */
exports.get_test_report = async (req, res) => {
    try {
        const { session_id } = req.query;
        if (!session_id) return res.status(400).json({ success: 0, message: "session_id is required" });
        const session = mongoose.isValidObjectId(session_id) ? await UserTest.findById(session_id).select("user patient").lean() : null;
        // doctors keep access (they open results of their patients)
        if (session && req.user.role !== "Doctor" && !(await canSee(session, req.user))) {
            return res.status(403).json({ success: 0, message: "This is not your test session" });
        }
        const r = await computeReport(session_id);
        let saved = await saveFilters(session_id, r.filters, req.user._id);
        if (!saved) saved = (await UserTest.create({ user: req.user._id, session_id: String(session_id), filters: r.filters })).toObject();
        return res.status(200).json({
            success: 1,
            data: {
                handicapScore: r.handicapScore,
                // HHIE: score, max, answered, total_questions, complete, version, category (No handicap | Mild | Moderate | Severe), label
                hhie: r.hhie,
                averageDecibal: r.averageDecibal,
                // where the hearing levels came from: pta_test | uploaded_report | mixed | none
                hearingSource: r.hearingSource,
                hearingCategory: r.hearingCategory,
                separate_category: r.separate_category,
                recommendation: r.recommendation,
                lifestyleGroup: r.lifestyleGroup,
                groupFilters: r.groupFilters,
                savedFilters: saved.filters,
            },
        });
    } catch (err) {
        console.error("Error in get_test_report:", err);
        res.status(500).json({ success: 0, message: "Server error" });
    }
};

exports.start_test = async (req, res) => {
    try {
        const user_id = req.user._id;
        // ?for_self=No – the test is for someone else (details follow with POST /ear-test)
        const resp = await UserTest.create({ user: user_id, for_self: req.query.for_self === "No" ? "No" : "Yes" });
        return res.json({ success: 1, message: "Start session", data: resp })

    } catch (err) {
        res.status(500).json({
            success: 0,
            message: err.message
        });
    }
}
exports.save_filter_selection = async (req, res) => {
    try {
        const user_id = req.user._id;
        const { session_id, key_name, value } = req.body;
        if (!key_name || value === undefined) {
            return res.status(400).json({
                success: 0,
                message: "key_name and value are required",
            });
        }

        let userTest = await UserTest.findOne({ user: user_id, _id: session_id });
        if (!userTest) {
            return res.json({ success: 0, message: "Session not found" })
        }
        const keyIndex = userTest.filters.findIndex(k => k.key_name === key_name);
        if (keyIndex > -1) {
            userTest.filters[keyIndex].key_value = value;
        } else {
            userTest.filters.push({ key_name, key_value: value });
        }
        await userTest.save();
        res.status(200).json({
            success: 1,
            message: "Filter selection saved successfully",
            data: userTest,
        });

    } catch (err) {
        res.status(500).json({
            success: 0,
            message: err.message
        });
    }
}

exports.get_my_test_session = async (req, res) => {
    try {
        const { session_id } = req.query;

        if (!session_id) {
            return res.status(400).json({ success: 0, message: "Session ID is required" });
        }
        const userTest = await UserTest.findOne({ _id: session_id }).lean();
        if (!userTest) {
            return res.status(404).json({ success: 0, message: "No test session found" });
        }
        const filterKeys = userTest.filters.map(f => f.key_name);
        const relatedSettings = await Setting.find({ type: { $in: filterKeys } })
            .lean();
        return res.status(200).json({
            success: 1,
            message: "User test session with allowed filters, questions, and related settings",
            data: relatedSettings,
            userTest
        });
    } catch (err) {
        res.status(500).json({
            success: 0,
            message: err.message,
        });
    }
};