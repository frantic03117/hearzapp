const { Schema, model } = require("mongoose");
const { randomUUID } = require("crypto");

const SEVERITIES = ["Not assessed", "No concern", "Mild", "Moderate", "Severe"];
const SECTION_KEYS = ["understanding", "expression", "speech_sounds", "fluency", "voice", "social", "swallowing", "development"];

const sectionSchema = new Schema({
    key: { type: String, enum: SECTION_KEYS, required: true },
    severity: { type: String, enum: SEVERITIES, default: "Not assessed" },
    // what the questionnaire gave; never changed by the therapist
    screening: { type: String, enum: SEVERITIES, default: null },
    // questions of this section answered with "Yes"
    findings: [String],
    answered: { type: Number, default: 0 },
    note: { type: String, trim: true, default: "" },
}, { _id: false });

const therapySchema = new Schema({
    session_no: Number,
    session_date: Date,
    duration_min: Number,
    goals: { type: String, trim: true, default: "" },
    activities: { type: String, trim: true, default: "" },
    progress_percent: { type: Number, min: 0, max: 100, default: null },
    observations: { type: String, trim: true, default: "" },
    home_practice: { type: String, trim: true, default: "" },
    next_session: { type: Date, default: null },
}, { _id: false });

/**
 * Speech and language reports.
 *   type   language (Language Assessment) | therapy (one Speech Therapy session)
 *   source auto   – made from the speech questionnaire
 *          upload – file uploaded by the patient
 *          staff  – written by a therapist / doctor / admin
 *   status screening (nobody has checked it) | reviewed (saved by a therapist)
 */
const schema = new Schema({
    report_no: { type: String, unique: true, default: () => `SLR-${randomUUID().split("-")[0].toUpperCase()}` },
    type: { type: String, enum: ["language", "therapy"], required: true },
    source: { type: String, enum: ["auto", "upload", "staff"], required: true },
    status: { type: String, enum: ["screening", "reviewed"], default: "screening" },
    title: { type: String, trim: true, default: "" },
    report_date: { type: Date, default: Date.now },

    // account the report belongs to, and the account of the person it is about (null: no account)
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    patient: { type: Schema.Types.ObjectId, ref: "User", default: null },
    for_self: { type: String, enum: ["Yes", "No"], default: "Yes" },
    // printed on the report, kept as they were on the report date
    person: {
        name: { type: String, trim: true, default: "" },
        age: { type: Number, default: null },
        gender: { type: String, trim: true, default: "" },
    },

    session: { type: Schema.Types.ObjectId, ref: "UserTest", default: null },
    questions: { type: Number, default: 0 },
    answered: { type: Number, default: 0 },

    sections: [sectionSchema],
    test_used: { type: String, trim: true, default: "" },
    diagnosis: { type: String, trim: true, default: "" },
    recommendations: { type: String, trim: true, default: "" },
    therapy: { type: therapySchema, default: null },
    file: { type: String, default: null },

    doctor: { type: Schema.Types.ObjectId, ref: "User", default: null },
    clinic: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewed_by: { type: String, default: null },
    reviewed_at: { type: Date, default: null },
    // who changed what, oldest first
    history: [new Schema({
        at: { type: Date, default: Date.now },
        by: Schema.Types.ObjectId,
        name: String,
        role: String,
        action: String,
        changes: [new Schema({ field: String, from: String, to: String }, { _id: false })],
    }, { _id: false })],
    is_deleted: { type: Boolean, default: false },
}, { timestamps: true });

schema.index({ user: 1, report_date: -1 });
schema.index({ patient: 1, report_date: -1 });
schema.index({ is_deleted: 1, report_date: -1 });
// one automatic report per test
schema.index({ session: 1 }, { unique: true, partialFilterExpression: { source: "auto" } });

module.exports = model("SpeechReport", schema);
module.exports.SEVERITIES = SEVERITIES;
module.exports.SECTION_KEYS = SECTION_KEYS;
