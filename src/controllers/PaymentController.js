/** Razorpay payments of appointments: order, checkout page, webhook, history. Rules: services/payments.js */
const moment = require("moment-timezone");
const jwt = require("jsonwebtoken");
const XLSX = require("xlsx");
const { SECRET_KEY } = require("../utils/config");
const Booking = require("../models/Booking");
const Payment = require("../models/Payment");
const User = require("../models/User");
const WebhookEvent = require("../models/WebhookEvent");
const P = require("../services/payments");
const { ok, fail, serverError, getPaging, buildPagination, escapeRegex } = require("../utils/response");

const TZ = "Asia/Kolkata";
const STAFF = ["Admin", "SubAdmin", "Employee"];
const isId = (v) => typeof v === "string" && /^[a-f\d]{24}$/i.test(v);
const time = (d) => (d ? moment(d).tz(TZ).format("DD-MM-YYYY HH:mm") : "");
const answer = (res, err) => (err instanceof P.PaymentError ? fail(res, err.message, err.status) : serverError(res, err));

/** POST /payment/order { booking_id } — order to pay with, and the address of the checkout page. */
exports.order = async (req, res) => {
    try {
        const { booking_id } = req.body;
        const booking = isId(booking_id) ? await Booking.findOne({ _id: booking_id, user: req.user._id }) : null;
        if (!booking) return fail(res, "Appointment not found", 404);
        const payment = await P.openOrder(booking);
        const key = jwt.sign({ pay: String(booking._id) }, SECRET_KEY, { expiresIn: "2h" });
        return ok(res, {
            path: `payment/checkout/${key}`, order_id: payment.order_id, key_id: P.KEY_ID,
            amount: payment.amount / 100, currency: payment.currency, pay_before: booking.pay_before,
        }, "Payment order");
    } catch (err) {
        return answer(res, err);
    }
};

/** GET /payment/status/:bookingId — the app asks this while the customer pays. */
exports.status = async (req, res) => {
    try {
        const booking = isId(req.params.bookingId) ? await Booking.findOne({ _id: req.params.bookingId, user: req.user._id }) : null;
        if (!booking) return fail(res, "Appointment not found", 404);
        const payment = await Payment.findOne({ booking: booking._id }).sort({ createdAt: -1 });
        let now = booking;
        if (payment && !P.isPaid(booking)) {
            // the webhook may be late or not set up
            await P.check(payment, 8).catch((e) => console.error("Payment check failed:", e?.error?.description || e.message));
            now = await Booking.findById(booking._id);
        }
        const last = payment ? (await Payment.findById(payment._id).lean()).attempts.at(-1) : null;
        return ok(res, {
            paid: P.isPaid(now), booking_status: now.status, payment_status: now.payment_status, can_pay: P.enabled() && !P.payBlocker(now),
            pay_before: now.pay_before, last_error: last?.status === "failed" ? last.error || "The payment failed" : null,
        }, "Payment status");
    } catch (err) {
        return answer(res, err);
    }
};

/* ------------------------------------------------------------------ checkout page */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const json = (v) => JSON.stringify(v).replace(/</g, "\\u003c");

function page(res, { title, text, ok: good, body = "", script = "" }, status = 200) {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    // Razorpay looks at the address of the page that opens it
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Content-Security-Policy", "object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    const mark = good === undefined ? "" : `<div class="mark ${good ? "good" : "bad"}">${good ? "&#10003;" : "!"}</div>`;
    return res.status(status).send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} | SoftHear</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:#F2F6FB;color:#14245A;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{width:100%;max-width:400px;background:#fff;border:1px solid #D7DEE8;border-radius:20px;padding:28px 24px;text-align:center}h1{font-size:22px;margin:0 0 6px}p{margin:0 0 16px;color:#5B6878}
dl{margin:0 0 20px;text-align:left}dl div{display:flex;justify-content:space-between;gap:16px;padding:10px 0;border-bottom:1px solid #E6EBF2}dt{color:#5B6878}dd{margin:0;font-weight:600;text-align:right}
button{width:100%;min-height:50px;border:0;border-radius:25px;background:#0077B6;color:#fff;font:600 16px system-ui,sans-serif;cursor:pointer}button:disabled{opacity:.6}button:focus-visible{outline:3px solid #7CC4EA;outline-offset:2px}
.mark{width:64px;height:64px;margin:0 auto 14px;border-radius:50%;font-size:34px;line-height:64px;color:#fff}.good{background:#1F7A45}.bad{background:#B3261E}#msg{min-height:24px;margin:14px 0 0;color:#B3261E}</style></head>
<body><main>${mark}<h1>${esc(title)}</h1><p>${esc(text)}</p>${body}</main>${script}</body></html>`);
}
const DONE = { title: "Payment received", text: "Your appointment is confirmed. Close this page and go back to the SoftHear app.", ok: true };
const problem = (res, text, status = 409) => page(res, { title: "Payment not possible", text: `${text} Close this page and go back to the SoftHear app.`, ok: false }, status);

async function bookingOfKey(key) {
    try {
        const id = jwt.verify(key, SECRET_KEY, { algorithms: ["HS256"] }).pay;
        return isId(id) ? await Booking.findById(id).populate([{ path: "doctor", select: "name" }, { path: "clinic", select: "name" }, { path: "service", select: "title" }, { path: "user", select: "name mobile email" }]) : null;
    } catch (_) {
        return null;
    }
}

exports.checkoutPage = async (req, res) => {
    try {
        const booking = await bookingOfKey(req.params.key);
        if (!booking) return problem(res, "This payment link has expired.", 404);
        if (P.isPaid(booking)) return page(res, DONE);
        const payment = await P.openOrder(await Booking.findById(booking._id));
        const amount = `₹${(payment.amount / 100).toLocaleString("en-IN")}`;
        const when = moment(booking.start_at).tz(TZ).format("ddd, D MMM YYYY, h:mm A");
        const rows = [["Service", booking.service?.title], ["Doctor", booking.doctor?.name], ["Clinic", booking.clinic?.name], ["Time", when], ["Amount", amount]];
        const options = {
            key: P.KEY_ID, order_id: payment.order_id, amount: payment.amount, currency: payment.currency, name: "SoftHear",
            description: `${booking.service?.title || "Appointment"} ${booking.manual_booking_id || ""}`.trim(),
            prefill: { name: booking.user?.name || "", contact: booking.user?.mobile || "", email: booking.user?.email || "" },
            theme: { color: "#0077B6" }, retry: { enabled: true },
        };
        return page(res, {
            title: "Pay for your appointment", text: booking.pay_before ? `Your time is reserved until ${moment(booking.pay_before).tz(TZ).format("h:mm A")}.` : "Check the details, then pay.",
            body: `<dl>${rows.filter((r) => r[1]).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl><button id="pay">Pay ${esc(amount)}</button><p id="msg" role="alert"></p>`,
            script: `<script src="https://checkout.razorpay.com/v1/checkout.js"></script><script>
(function(){var b=document.getElementById("pay"),m=document.getElementById("msg"),label=b.textContent,o=${json(options)};
function say(t,busy){m.textContent=t||"";b.disabled=!!busy;b.textContent=busy?"Please wait…":label}
if(!window.Razorpay){say("The payment window could not be loaded. Check your internet connection and reload this page.");b.disabled=true;return}
o.handler=function(r){say("",true);
fetch(location.href,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(r)}).then(function(x){return x.json()}).then(function(x){
if(x.success==1)location.reload();else say(x.message)}).catch(function(){say("",true);setTimeout(function(){location.reload()},3000)})};
o.modal={ondismiss:function(){say("The payment was not completed. You can try again.")}};
var r=new Razorpay(o);b.addEventListener("click",function(){say("");r.open()});})();</script>`,
        });
    } catch (err) {
        if (err instanceof P.PaymentError) return problem(res, err.message, err.status);
        console.error(err);
        return problem(res, "Something went wrong.", 500);
    }
};

/** POST /payment/checkout/:key — what Razorpay's window returned, checked with the signature and with Razorpay. */
exports.checkoutDone = async (req, res) => {
    try {
        const booking = await bookingOfKey(req.params.key);
        if (!booking) return fail(res, "This payment link has expired", 404);
        const { booking: now } = await P.verify(booking, req.body);
        return P.isPaid(now) ? ok(res, null, "Payment received") : fail(res, "Your payment is being processed. The app shows it when it has arrived.", 202);
    } catch (err) {
        if (err instanceof P.PaymentError) return fail(res, err.message, err.status);
        console.error(err?.error || err);
        return fail(res, "The payment could not be checked yet. The app shows it when it has arrived.", 502);
    }
};

/* ------------------------------------------------------------------ webhook */
exports.webhook = async (req, res) => {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) {
        console.error("Razorpay webhook: RAZORPAY_WEBHOOK_SECRET is missing in .env");
        return fail(res, "Webhook is not set up", 503); // Razorpay tries again later
    }
    if (!req.rawBody || !P.sameText(P.hmac(req.rawBody, secret), req.get("x-razorpay-signature"))) return fail(res, "Wrong signature", 400);
    let event;
    try { event = JSON.parse(req.rawBody.toString("utf8")); } catch (_) { return fail(res, "Invalid body"); }
    // without the header the content itself is the id
    const id = String(req.get("x-razorpay-event-id") || P.hmac(req.rawBody, "event")).slice(0, 100);
    try {
        const entity = event.payload?.payment?.entity;
        try {
            await WebhookEvent.create({ _id: id, event: event.event, order_id: entity?.order_id || null, payment_id: entity?.id || event.payload?.refund?.entity?.payment_id || null });
        } catch (e) {
            if (e.code !== 11000) throw e;
            const earlier = await WebhookEvent.findByIdAndUpdate(id, { $inc: { times: 1 } });
            if (["done", "ignored"].includes(earlier?.status)) return ok(res, null, "Already handled");
            // it failed before: do it again
        }
        const ours = await P.handleEvent(event);
        await WebhookEvent.updateOne({ _id: id }, { $set: { status: ours ? "done" : "ignored", error: null } });
        return ok(res, null, "Handled");
    } catch (err) {
        console.error("Razorpay webhook failed:", err?.error || err);
        await WebhookEvent.updateOne({ _id: id }, { $set: { status: "failed", error: String(err?.error?.description || err?.message || err).slice(0, 500) } }).catch(() => {});
        return fail(res, "Not handled", 500); // Razorpay sends it again
    }
};

/* ------------------------------------------------------------------ history */
async function filterOf(q, me) {
    if (!STAFF.includes(me.role)) return { user: me._id, ...(isId(q.booking) ? { booking: q.booking } : {}) };
    const f = {};
    if (["created", "paid", "cancelled", "refunded"].includes(q.status)) f.status = q.status;
    if (q.needs_refund === "true") f.needs_refund = true;
    if (isId(q.booking)) f.booking = q.booking;
    if (isId(q.user)) f.user = q.user;
    if (q.keyword) {
        const like = { $regex: escapeRegex(q.keyword), $options: "i" };
        const [users, bookings] = await Promise.all([
            User.find({ $or: [{ name: like }, { mobile: like }] }).limit(500).distinct("_id"),
            Booking.find({ $or: [{ manual_booking_id: like }, { bill_no: like }] }).limit(500).distinct("_id"),
        ]);
        f.$or = [{ user: { $in: users } }, { booking: { $in: bookings } }, { order_id: like }, { "attempts.payment_id": like }];
    }
    const range = {};
    if (moment(q.from, "YYYY-MM-DD", true).isValid()) range.$gte = moment.tz(q.from, TZ).startOf("day").toDate();
    if (moment(q.to, "YYYY-MM-DD", true).isValid()) range.$lte = moment.tz(q.to, TZ).endOf("day").toDate();
    if (Object.keys(range).length) f.createdAt = range;
    return f;
}
const POPULATE = [
    { path: "user", select: "name mobile custom_request_id profile_image" },
    { path: "booking", select: "manual_booking_id bill_no start_at mode status payment_status doctor clinic service", populate: [{ path: "doctor", select: "name" }, { path: "clinic", select: "name" }, { path: "service", select: "title" }] },
];
const view = (p) => ({ ...p, amount: p.amount / 100, attempts: p.attempts.map((a) => ({ ...a, amount: a.amount / 100 })), refunds: p.refunds.map((r) => ({ ...r, amount: r.amount / 100 })) });

exports.list = async (req, res) => {
    try {
        const f = await filterOf(req.query, req.user);
        const { page: no, perPage, skip } = getPaging(req.query, 25);
        const [totalDocs, rows] = await Promise.all([Payment.countDocuments(f), Payment.find(f).populate(POPULATE).sort({ createdAt: -1 }).skip(skip).limit(perPage).lean()]);
        return ok(res, rows.map(view), "Payments", { pagination: buildPagination(no, perPage, totalDocs) });
    } catch (err) {
        return serverError(res, err);
    }
};

exports.exportXlsx = async (req, res) => {
    try {
        const list = await Payment.find(await filterOf(req.query, req.user)).populate(POPULATE).sort({ createdAt: -1 }).limit(10000).lean();
        const rows = list.map((p, i) => ({
            "S.No": i + 1, "Date": time(p.createdAt), "Status": p.needs_refund ? "Refund due" : p.status, "Amount": p.amount / 100, "Currency": p.currency,
            "Patient": p.user?.name || "", "Mobile": p.user?.mobile || "", "Booking no": p.booking?.manual_booking_id || "", "Bill no": p.booking?.bill_no || "",
            "Appointment": time(p.booking?.start_at), "Service": p.booking?.service?.title || "", "Doctor": p.booking?.doctor?.name || "", "Clinic": p.booking?.clinic?.name || "",
            "Paid at": time(p.paid_at), "Method": p.method || "", "Payment ID": p.payment_id || "", "Order ID": p.order_id || "", "Tries": p.attempts.length,
            "Refunded": p.refunds.filter((r) => r.status === "processed").reduce((a, r) => a + r.amount, 0) / 100, "Note": p.refund_reason || "",
        }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: "No records" }]), "Payments");
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="payments-${moment().tz(TZ).format("YYYYMMDD-HHmm")}.xlsx"`);
        return res.send(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
    } catch (err) {
        return serverError(res, err);
    }
};
