const { Schema, model } = require("mongoose");

const schema = new Schema({
    user: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
        index: true
    },
    session_id: {
        type: Schema.Types.ObjectId,
        ref: "UserTest",
        default: null
    },
    // copy of the question text at answer time
    question_text: {
        type: String,
        default: null
    },
    question: {
        type: Schema.Types.ObjectId,
        ref: "SuggestionQuestion"
    },
    answer: {
        type: Schema.Types.Mixed,
    }
}, { timestamps: true });
schema.index({ user: 1, question: 1, session_id: 1 });
module.exports = new model('SuggestionQuestionAttempt', schema);