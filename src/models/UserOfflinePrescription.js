const { Schema, model } = require("mongoose");

const schema = new Schema({
    session_id: {
        type: Schema.Types.ObjectId,
        ref: "UserTest",
        required: true
    },
    user: {
        type: Schema.Types.ObjectId,
        ref: "User"
    },
    file: {
        type: String
    },
    description: {
        type: String
    },
    // overall hearing loss (dB HL)
    hl_degree: {
        type: Number
    },
    // typed in from the uploaded report: RT / LT dB HL
    right_ear_db: {
        type: Number,
        default: null
    },
    left_ear_db: {
        type: Number,
        default: null
    }
}, { timestamps: true });

schema.index({ session_id: 1, createdAt: -1 });

module.exports = new model('UserOfflinePrescription', schema);