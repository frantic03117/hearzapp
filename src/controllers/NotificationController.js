/** Notifications of the signed-in person, and messages written by an admin. Rules: services/notifications.js */
const Notification = require("../models/Notification");
const NotificationMessage = require("../models/NotificationMessage");
const N = require("../services/notifications");
const { ok, fail, serverError, getPaging, buildPagination } = require("../utils/response");

const AUDIENCES = ["selected", "users", "therapists", "everyone"];
const unreadOf = (user) => Notification.countDocuments({ user, read_at: null });

/** GET /notification */
exports.list = async (req, res) => {
    try {
        const f = { user: req.user._id, ...(req.query.unread === "true" ? { read_at: null } : {}) };
        const { page, perPage, skip } = getPaging(req.query, 20);
        const [totalDocs, rows] = await Promise.all([
            Notification.countDocuments(f),
            Notification.find(f).select("type title body link read_at createdAt").sort({ createdAt: -1, _id: -1 }).skip(skip).limit(perPage).lean(),
        ]);
        return ok(res, rows, "Notifications", { pagination: buildPagination(page, perPage, totalDocs) });
    } catch (err) {
        return serverError(res, err);
    }
};

/** GET /notification/unread */
exports.unread = async (req, res) => {
    try {
        return ok(res, { unread: await unreadOf(req.user._id) }, "Unread notifications");
    } catch (err) {
        return serverError(res, err);
    }
};

/** PUT /notification/read { id } or { all: true } */
exports.read = async (req, res) => {
    try {
        const { id, all } = req.body;
        if (all !== true && !N.isId(id)) return fail(res, "Send the id of a notification, or all: true");
        await Notification.updateMany({ user: req.user._id, read_at: null, ...(all === true ? {} : { _id: id }) }, { $set: { read_at: new Date() } });
        return ok(res, { unread: await unreadOf(req.user._id) }, "Marked as read");
    } catch (err) {
        return serverError(res, err);
    }
};

/** GET /notification/audience?audience=users — how many people a message would reach. */
exports.audience = async (req, res) => {
    try {
        const { audience } = req.query;
        if (!AUDIENCES.slice(1).includes(audience)) return fail(res, "Choose who gets the notification");
        return ok(res, { total: await N.countAudience(audience) }, "Receivers");
    } catch (err) {
        return serverError(res, err);
    }
};

/** POST /notification/send { audience, receivers, title, body, request_key } */
exports.send = async (req, res) => {
    try {
        const title = String(req.body.title ?? "").trim();
        const body = String(req.body.body ?? "").trim();
        const { audience } = req.body;
        const request_key = String(req.body.request_key ?? "").slice(0, 80);
        if (!title || !body) return fail(res, "Write a title and a message");
        if (title.length > 100) return fail(res, "The title can have 100 letters at most");
        if (body.length > 1000) return fail(res, "The message can have 1000 letters at most");
        if (!AUDIENCES.includes(audience)) return fail(res, "Choose who gets the notification");
        if (request_key.length < 8) return fail(res, "request_key is required");
        const receivers = audience === "selected" ? [...new Set(Array.isArray(req.body.receivers) ? req.body.receivers : [])] : [];
        if (audience === "selected") {
            if (!receivers.length) return fail(res, "Choose at least one user or therapist");
            if (receivers.length > 500 || !receivers.every(N.isId)) return fail(res, "Choose up to 500 users or therapists");
        }
        let message = await NotificationMessage.findOne({ request_key });
        if (!message) {
            if (!(await N.countAudience(audience, receivers))) return fail(res, "Nobody would get this notification");
            try {
                message = await NotificationMessage.create({ title, body, audience, receivers, request_key, sent_by: req.user._id, sent_by_name: req.user.name || req.user.email || "" });
            } catch (e) {
                if (e.code !== 11000) throw e; // the same request twice at once
                message = await NotificationMessage.findOne({ request_key });
            }
        }
        if (!message.done) message = await N.deliver(message);
        return ok(res, message, message.total === 1 ? "Notification sent to 1 person" : `Notification sent to ${message.total} people`);
    } catch (err) {
        return serverError(res, err);
    }
};

/** GET /notification/sent */
exports.sent = async (req, res) => {
    try {
        const { page, perPage, skip } = getPaging(req.query, 20);
        const [totalDocs, rows] = await Promise.all([
            NotificationMessage.countDocuments(),
            NotificationMessage.find().select("-request_key").sort({ createdAt: -1 }).skip(skip).limit(perPage).lean(),
        ]);
        const ids = rows.map((r) => r._id);
        const names = rows.map((r) => ({ ...r, count: r.receivers.length, receivers: r.receivers.slice(0, 3) }));
        await NotificationMessage.populate(names, { path: "receivers", select: "name mobile role" });
        const read = new Map((await Notification.aggregate([
            { $match: { message: { $in: ids }, read_at: { $ne: null } } }, { $group: { _id: "$message", n: { $sum: 1 } } },
        ])).map((r) => [String(r._id), r.n]));
        return ok(res, names.map((r) => ({ ...r, read: read.get(String(r._id)) || 0 })), "Sent notifications", { pagination: buildPagination(page, perPage, totalDocs) });
    } catch (err) {
        return serverError(res, err);
    }
};
