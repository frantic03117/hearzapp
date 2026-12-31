const { Schema, model } = require("mongoose");

/** Razorpay events already received. _id is Razorpay's event id, so a repeated event is recognised. */
const schema = new Schema({
    _id: String,
    event: String,
    order_id: { type: String, default: null },
    payment_id: { type: String, default: null },
    status: { type: String, enum: ["received", "done", "ignored", "failed"], default: "received" },
    times: { type: Number, default: 1 },
    error: { type: String, default: null },
}, { timestamps: true });

schema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

module.exports = model("WebhookEvent", schema);
