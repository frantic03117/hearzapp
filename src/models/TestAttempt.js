const { Schema, model } = require("mongoose");

const testAttemptSchema = new Schema({
    session_id: {
        type: Schema.Types.ObjectId,
        ref: "UserTest",
        required: true
    },
    test_name: {
        type: Schema.Types.ObjectId,
        ref: "Setting",
        required: true
    },
    user: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    question: {
        type: Schema.Types.ObjectId,
        ref: "TestQuestion",
        required: true
    },
    selectedOption: {
        type: Schema.Types.ObjectId
    },
    answerText: {
        type: String
    },
    // copies at answer time, so responses stay readable if the question is edited or deleted later
    question_text: {
        type: String,
        default: null
    },
    test_title: {
        type: String,
        default: null
    },
    isCorrect: {
        type: Boolean,
        default: null
    },
    score: {
        type: Number,
        default: 0
    }
}, { timestamps: true });

testAttemptSchema.index({ session_id: 1, test_name: 1, question: 1 });
testAttemptSchema.index({ test_name: 1, user: 1 });

module.exports = model("TestAttempt", testAttemptSchema);
