const { Schema, model } = require("mongoose");

/** A notification an admin wrote. Each receiver has a Notification with `message`. */
const schema = new Schema({
    title: { type: String, required: true, maxlength: 150 },
    body: { type: String, required: true, maxlength: 1000 },
    audience: { type: String, enum: ["selected", "users", "therapists", "everyone"], required: true },
    receivers: [{ type: Schema.Types.ObjectId, ref: "User" }], // only for "selected"
    total: { type: Number, default: 0 },
    done: { type: Boolean, default: false }, // false: sending stopped halfway
    sent_by: { type: Schema.Types.ObjectId },
    sent_by_name: { type: String, default: "" },
    // a repeated click or request does not send twice
    request_key: { type: String, required: true, unique: true },
}, { timestamps: true });

schema.index({ createdAt: -1 });

module.exports = model("NotificationMessage", schema);
