const { Schema, model } = require("mongoose");

/**
 * One Razorpay order of an appointment, with every payment attempt made on it.
 * A booking has at most one active order (open or paid), so it can't be paid twice.
 */
const schema = new Schema({
    booking: { type: Schema.Types.ObjectId, ref: "Booking", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    amount: { type: Number, required: true }, // paise
    currency: { type: String, default: "INR" },
    // created: waiting for the money | paid | cancelled: closed without payment | refunded
    status: { type: String, enum: ["created", "paid", "cancelled", "refunded"], default: "created" },
    active: { type: Boolean, default: true },
    order_id: { type: String },
    payment_id: { type: String },
    method: { type: String, default: null },
    paid_at: { type: Date, default: null },
    confirmed_by: { type: String, default: null }, // app | webhook | check
    attempts: [new Schema({
        payment_id: String,
        status: String, // Razorpay: created, authorized, captured, failed, refunded
        method: String,
        amount: Number,
        error: String,
        at: { type: Date, default: Date.now },
    }, { _id: false })],
    refunds: [new Schema({ refund_id: String, payment_id: String, amount: Number, status: String, at: { type: Date, default: Date.now } }, { _id: false })],
    // money arrived that has no appointment: somebody has to refund it in Razorpay
    needs_refund: { type: Boolean, default: false },
    refund_reason: { type: String, default: null },
    checked_at: { type: Date, default: null },
}, { timestamps: true });

schema.index({ booking: 1 }, { unique: true, name: "one_active_order", partialFilterExpression: { active: true } });
schema.index({ order_id: 1 }, { unique: true, partialFilterExpression: { order_id: { $type: "string" } } });
schema.index({ payment_id: 1 }, { unique: true, partialFilterExpression: { payment_id: { $type: "string" } } });
schema.index({ createdAt: -1 });

module.exports = model("Payment", schema);
