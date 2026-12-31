const { Schema, model } = require("mongoose");

/** One notification of one person (app user, therapist or admin). Made in services/notifications.js. */
const schema = new Schema({
    user: { type: Schema.Types.ObjectId, required: true }, // users or admins collection
    type: { type: String, enum: ["welcome", "test", "download", "account", "custom"], required: true },
    title: { type: String, required: true, maxlength: 150 },
    body: { type: String, default: "", maxlength: 1000 },
    // what opens on a tap: hearing_test, questionnaire, speech_report, user, doctor or none
    link: {
        type: new Schema({ screen: String, id: Schema.Types.ObjectId, user: Schema.Types.ObjectId }, { _id: false }),
        default: null,
    },
    // written by an admin
    message: { type: Schema.Types.ObjectId, ref: "NotificationMessage" },
    // the same event never makes a second notification, e.g. "welcome" or "test:<id>"
    key: { type: String },
    read_at: { type: Date, default: null },
}, { timestamps: true });

schema.index({ user: 1, createdAt: -1 });
schema.index({ user: 1, read_at: 1 });
schema.index({ message: 1 }, { sparse: true });
schema.index({ user: 1, key: 1 }, { unique: true, partialFilterExpression: { key: { $type: "string" } } });

module.exports = model("Notification", schema);
