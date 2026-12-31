/**
 * Razorpay payments of appointments.
 *
 * No double payment:
 *   - one active order per booking (unique index in models/Payment.js), reused for every try
 *   - Razorpay takes one successful payment per order
 *   - the app, the webhook and the check below all end in confirm(), which may run any number of times
 * .env: TEST_KEY_ID, TEST_SECRET_KEY (or RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET), RAZORPAY_WEBHOOK_SECRET,
 *       PAYMENT_HOLD_MINUTES (how long a time stays reserved without payment, default 30)
 */
const crypto = require("crypto");
const moment = require("moment-timezone");
const Razorpay = require("razorpay");
const Booking = require("../models/Booking");
const Payment = require("../models/Payment");
const Slot = require("../models/Slot");
const User = require("../models/User");
const S = require("./schedule");

const KEY_ID = process.env.RAZORPAY_KEY_ID || process.env.TEST_KEY_ID || "";
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || process.env.TEST_SECRET_KEY || "";
const HOLD_MINUTES = Math.max(parseInt(process.env.PAYMENT_HOLD_MINUTES, 10) || 30, 5);
const CLOSED = ["Completed", "Cancelled", "cancelled", "No-Show"];
const PAID = ["success", "paid"];

class PaymentError extends Error {
    constructor(message, status = 400) { super(message); this.status = status; }
}
const enabled = () => !!(KEY_ID && KEY_SECRET);
let client = null;
function razorpay() {
    if (!enabled()) throw new PaymentError("Online payment is not available right now", 503);
    client = client || new Razorpay({ key_id: KEY_ID, key_secret: KEY_SECRET });
    return client;
}
/** Text of an error of the Razorpay library ({ statusCode, error: { description } }). */
const reason = (e) => e?.error?.description || e?.message || "Unknown error";

const isPaid = (b) => PAID.includes(String(b?.payment_status || "").toLowerCase());
const same = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);

/** Compares two signatures without telling by the time where they differ. */
function sameText(a, b) {
    const x = Buffer.from(String(a ?? "")), y = Buffer.from(String(b ?? ""));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
}
const hmac = (body, secret) => crypto.createHmac("sha256", secret).update(body).digest("hex");

/** Fee of a doctor for a service in rupees, null when none is set. Never taken from the client. */
function feeOf(doctor, service, mode) {
    const field = mode === "Online" ? "online_fee" : "offline_fee";
    const own = (doctor?.category_fee || []).find((f) => service && same(f.category, service));
    for (const v of [own?.[field], doctor?.[field], doctor?.consultation_charge]) {
        if (v !== undefined && v !== null && v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0) return Number(v);
    }
    return null;
}

/** Why this booking can't be paid now, null when it can. */
function payBlocker(b) {
    if (isPaid(b)) return "This appointment is already paid";
    if (CLOSED.includes(b.status)) return `This appointment is ${String(b.status).toLowerCase()}`;
    if (b.status !== "pending") return "No online payment is needed for this appointment";
    if (moment(b.start_at).isBefore(moment())) return "The time of this appointment has passed";
    if (b.pay_before && moment(b.pay_before).isBefore(moment())) return "The time to pay is over. Please book again.";
    return null;
}

/** The order to pay a booking with: the open one, or a new one. */
async function openOrder(booking) {
    const blocked = payBlocker(booking);
    if (blocked) throw new PaymentError(blocked, 409);
    let fee = booking.fee;
    if (fee === undefined || fee === null) { // booked before the fee was stored
        const doctor = await User.findById(booking.doctor).select("category_fee online_fee offline_fee consultation_charge").lean();
        fee = feeOf(doctor, booking.service, booking.mode);
        if (!fee) throw new PaymentError("No fee is set for this appointment. Please contact the clinic.", 409);
        await Booking.updateOne({ _id: booking._id }, { $set: { fee } });
    }
    const rzp = razorpay();
    for (let i = 0; i < 20; i++) {
        const open = await Payment.findOne({ booking: booking._id, active: true });
        if (open?.status === "paid") throw new PaymentError("This appointment is already paid", 409);
        if (open?.order_id) return open;
        if (open && Date.now() - open.createdAt.getTime() < 30000) { // another request is creating it
            await new Promise((r) => setTimeout(r, 300));
            continue;
        }
        if (open) await Payment.deleteOne({ _id: open._id, order_id: { $exists: false } }); // left over from a crash
        let mine;
        try {
            // first our record, then the order: two requests at once can't create two orders
            mine = await Payment.create({ booking: booking._id, user: booking.user, amount: Math.round(fee * 100) });
        } catch (e) {
            if (e.code === 11000) continue;
            throw e;
        }
        try {
            const order = await rzp.orders.create({
                amount: mine.amount, currency: mine.currency, receipt: String(mine._id),
                notes: { booking_id: String(booking._id), booking_number: String(booking.manual_booking_id || "") },
                payment: { capture: "automatic", capture_options: { automatic_expiry_period: 12, manual_expiry_period: 7200, refund_speed: "normal" } },
            });
            mine.order_id = order.id;
            await mine.save();
            await Booking.updateOne({ _id: booking._id }, { $set: { gateway_order_id: order.id } });
            return mine;
        } catch (e) {
            await Payment.deleteOne({ _id: mine._id });
            console.error("Razorpay order failed:", reason(e));
            throw new PaymentError("The payment could not be started. Please try again.", 502);
        }
    }
    throw new PaymentError("The payment is being prepared. Please try again.", 409);
}

/** Adds or updates one attempt in the history of an order. */
async function saveAttempt(orderId, p) {
    const attempt = { payment_id: p.id, status: p.status, method: p.method || null, amount: p.amount, error: p.error_description || null, at: p.created_at ? new Date(p.created_at * 1000) : new Date() };
    // events can arrive in any order: "failed" or "authorized" never replaces "captured"
    const final = ["captured", "refunded"].includes(p.status);
    const known = await Payment.updateOne(
        { order_id: orderId, attempts: { $elemMatch: { payment_id: p.id, ...(final ? {} : { status: { $nin: ["captured", "refunded"] } }) } } },
        { $set: { "attempts.$": attempt } },
    );
    if (!known.matchedCount) await Payment.updateOne({ order_id: orderId, "attempts.payment_id": { $ne: p.id } }, { $push: { attempts: attempt } });
}

async function refundDue(id, why) {
    const { needs_refund, refund_reason: before } = (await Payment.findById(id).select("needs_refund refund_reason").lean()) || {};
    const reason = !needs_refund || !before ? why : before.includes(why) ? before : `${before}. ${why}`;
    await Payment.updateOne({ _id: id }, { $set: { needs_refund: true, refund_reason: reason } });
}

/** A payment came back completely. */
function isBack(payment, paymentId) {
    const amount = payment.attempts.find((a) => a.payment_id === paymentId)?.amount ?? payment.amount;
    return payment.refunds.filter((r) => r.payment_id === paymentId && r.status === "processed").reduce((sum, r) => sum + r.amount, 0) >= amount;
}

/** Puts a paid order on its booking. */
async function applyToBooking(payment) {
    const paid = { payment_status: "Success", paid_at: payment.paid_at, payment_id: payment.payment_id, gateway_order_id: payment.order_id, pay_before: null };
    const done = await Booking.findOneAndUpdate({ _id: payment.booking, status: { $nin: CLOSED } }, { $set: { ...paid, status: "booked" } }, { new: true });
    if (done) return done;
    const booking = await Booking.findById(payment.booking);
    if (!booking) { await refundDue(payment._id, "The appointment no longer exists"); return null; }
    if (isPaid(booking) || ["Refund due", "Refunded"].includes(booking.payment_status)) return booking;
    if (["Completed", "No-Show"].includes(booking.status)) {
        return Booking.findByIdAndUpdate(booking._id, { $set: paid }, { new: true });
    }
    // the time was released because the payment came late: take it back when it is still free
    if (booking.cancelled_by_role === "System" && moment(booking.start_at).isAfter(moment())) {
        const start = moment(booking.start_at).tz(S.TZ), startMin = start.hours() * 60 + start.minutes();
        const r = await S.reserve({ doctor: booking.doctor, clinic: booking.clinic, date: start.format("YYYY-MM-DD"), startMin, endMin: startMin + booking.duration });
        if (!r.error) {
            const back = await Booking.findOneAndUpdate(
                { _id: booking._id, status: "Cancelled", booked_slot: null },
                { $set: { ...paid, status: "booked", booked_slot: r.block._id, cancelled_by_role: null, cancelled_at: null, cancel_reason: null } }, { new: true },
            );
            if (back) return back;
            await Slot.deleteOne({ _id: r.block._id });
            const now = await Booking.findById(booking._id);
            if (isPaid(now)) return now; // a parallel request was faster
        }
    }
    await refundDue(payment._id, "Paid after the appointment was cancelled");
    return Booking.findByIdAndUpdate(booking._id, { $set: { ...paid, payment_status: "Refund due" } }, { new: true });
}

/**
 * A payment of Razorpay (`p`: its payment entity) arrived for an order. Safe to call any number of times.
 * -> { payment, booking } ; payment is null for orders that are not ours.
 */
async function confirm(orderId, p, by) {
    let payment = await Payment.findOne({ order_id: orderId });
    if (!payment) return { payment: null, booking: null };
    if (p.order_id && p.order_id !== orderId) throw new PaymentError("The payment belongs to another order");
    if (p.status === "authorized") {
        // normally Razorpay captures by itself
        try {
            p = await razorpay().payments.capture(p.id, p.amount, p.currency);
        } catch (e) {
            p = await razorpay().payments.fetch(p.id); // captured meanwhile
        }
    }
    await saveAttempt(orderId, p);
    if (p.status !== "captured") return { payment: await Payment.findById(payment._id), booking: await Booking.findById(payment.booking) };
    if (p.amount !== payment.amount || p.currency !== payment.currency) {
        if (!isBack(payment, p.id)) await refundDue(payment._id, `Wrong amount: ${p.amount / 100} ${p.currency} (${p.id})`);
        console.error(`Payment ${p.id}: wrong amount for order ${orderId}`);
        return { payment: await Payment.findById(payment._id), booking: await Booking.findById(payment.booking) };
    }
    const now = await Payment.findOneAndUpdate(
        { order_id: orderId, status: { $in: ["created", "cancelled"] } },
        { $set: { status: "paid", payment_id: p.id, method: p.method || null, paid_at: p.created_at ? new Date(p.created_at * 1000) : new Date(), confirmed_by: by } },
        { new: true },
    );
    payment = now || await Payment.findOne({ order_id: orderId });
    if (!now && payment.payment_id !== p.id) {
        if (!isBack(payment, p.id)) await refundDue(payment._id, `Paid twice: ${p.id}`);
        return { payment: await Payment.findById(payment._id), booking: await Booking.findById(payment.booking) };
    }
    // also when it was paid before: the server may have stopped between the two steps
    const booking = payment.status === "paid" ? await applyToBooking(payment) : await Booking.findById(payment.booking);
    return { payment: await Payment.findById(payment._id), booking };
}

/** Asks Razorpay what happened to an order. At most every `seconds` seconds. */
async function check(payment, seconds = 0) {
    if (!payment?.order_id || !["created", "cancelled"].includes(payment.status)) return;
    const claimed = await Payment.updateOne(
        { _id: payment._id, $or: [{ checked_at: null }, { checked_at: { $lte: new Date(Date.now() - seconds * 1000) } }] }, { $set: { checked_at: new Date() } },
    );
    if (!claimed.matchedCount) return;
    const { items = [] } = await razorpay().orders.fetchPayments(payment.order_id);
    for (const p of [...items].sort((a, b) => a.created_at - b.created_at)) await confirm(payment.order_id, p, "check");
}

/** What the app gets back from checkout. */
async function verify(booking, { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature }) {
    const payment = await Payment.findOne({ order_id: String(orderId || ""), booking: booking._id });
    if (!payment || !sameText(hmac(`${orderId}|${paymentId}`, KEY_SECRET), signature)) throw new PaymentError("The payment could not be verified");
    return confirm(payment.order_id, await razorpay().payments.fetch(String(paymentId)), "app");
}

/** Cancels an unpaid booking and frees its time. Null when it was paid or closed meanwhile. */
async function release(bookingId, { role, why }) {
    const before = await Booking.findOneAndUpdate(
        { _id: bookingId, status: { $nin: CLOSED }, payment_status: { $nin: ["Success", "Paid"] } },
        { $set: { status: "Cancelled", booked_slot: null, pay_before: null, cancelled_at: new Date(), cancelled_by_role: role, cancel_reason: why } },
    );
    if (!before) return null;
    if (before.booked_slot) await Slot.deleteOne({ _id: before.booked_slot });
    await Payment.updateOne({ booking: bookingId, active: true, status: "created" }, { $set: { status: "cancelled", active: false } });
    return before;
}

/** Frees the times that were not paid in time. Runs every minute. */
let running = false;
async function releaseUnpaid() {
    if (running) return;
    running = true;
    try {
        const late = await Booking.find({ status: "pending", pay_before: { $lt: new Date() } }).select("_id pay_before").limit(200).lean();
        for (const b of late) {
            try {
                await check(await Payment.findOne({ booking: b._id, active: true })); // the webhook may be missing
            } catch (e) {
                console.error("Payment check failed:", reason(e));
                // Razorpay can't be reached: keep the time a little longer
                if (Date.now() - new Date(b.pay_before).getTime() < 60 * 60 * 1000) continue;
            }
            await release(b._id, { role: "System", why: "Not paid in time" });
        }
    } catch (e) {
        console.error("Unpaid bookings:", e);
    } finally {
        running = false;
    }
}
const startJobs = () => setInterval(releaseUnpaid, 60 * 1000).unref();

/** Refund made in the Razorpay dashboard. */
async function refund(entity) {
    const payment = await Payment.findOne({ "attempts.payment_id": entity.payment_id });
    if (!payment) return false;
    const item = { refund_id: entity.id, payment_id: entity.payment_id, amount: entity.amount, status: entity.status, at: entity.created_at ? new Date(entity.created_at * 1000) : new Date() };
    // "created" may arrive after "processed"
    const known = await Payment.updateOne({ _id: payment._id, refunds: { $elemMatch: { refund_id: entity.id, status: { $ne: "processed" } } } }, { $set: { "refunds.$": item } });
    if (!known.matchedCount) await Payment.updateOne({ _id: payment._id, "refunds.refund_id": { $ne: entity.id } }, { $push: { refunds: item } });
    const now = await Payment.findById(payment._id);
    if (!isBack(now, entity.payment_id)) return true;
    if (now.payment_id === entity.payment_id) {
        await Payment.updateOne({ _id: now._id }, { $set: { status: "refunded" } });
        await Booking.updateOne({ _id: now.booking }, { $set: { payment_status: "Refunded" } });
    }
    // is there still money that has no appointment?
    const booking = await Booking.findById(now.booking).select("payment_status").lean();
    const open = now.attempts.some((a) => a.status === "captured" && !isBack(now, a.payment_id) && (a.payment_id !== now.payment_id || booking?.payment_status === "Refund due"));
    if (!open) await Payment.updateOne({ _id: now._id }, { $set: { needs_refund: false } });
    return true;
}

/** Handles a verified webhook. True when it was about one of our orders. */
async function handleEvent(event) {
    const payment = event.payload?.payment?.entity;
    const refunded = event.payload?.refund?.entity;
    if (refunded) return refund(refunded);
    if (payment?.order_id && ["payment.authorized", "payment.captured", "payment.failed", "order.paid"].includes(event.event)) {
        return !!(await confirm(payment.order_id, payment, "webhook")).payment;
    }
    return false;
}

/** After staff cancelled a booking: close its order, or note that the money has to go back. */
async function bookingCancelled(booking) {
    if (isPaid(booking)) {
        const r = await Payment.updateOne({ booking: booking._id, status: "paid" }, { $set: { needs_refund: true, refund_reason: "The clinic cancelled the appointment" } });
        if (r.matchedCount) await Booking.updateOne({ _id: booking._id }, { $set: { payment_status: "Refund due" } });
    } else {
        await Payment.updateOne({ booking: booking._id, active: true, status: "created" }, { $set: { status: "cancelled", active: false } });
    }
}

module.exports = { KEY_ID, HOLD_MINUTES, PaymentError, enabled, isPaid, feeOf, payBlocker, openOrder, check, verify, release, releaseUnpaid, startJobs, handleEvent, bookingCancelled, hmac, sameText };
