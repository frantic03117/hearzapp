const Prescription = require("../models/Prescription");
const PrescriptionCategory = require("../models/PrescriptionCategory");
const User = require("../models/User");
const mongoose = require("mongoose");
const isId = (v) => mongoose.Types.ObjectId.isValid(v);

const makeSlug = (title) => {
    return title
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-');
}
const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Validate { title, order } -> { data } | { error } */
async function categoryInput(body, id = null) {
    const title = String(body.title ?? "").trim();
    if (title.length < 2 || title.length > 100) return { error: "Title must be 2-100 characters" };
    const slug = makeSlug(title);
    if (!slug) return { error: "Title must contain letters or numbers" };
    const dup = await PrescriptionCategory.findOne({ slug, ...(id ? { _id: { $ne: id } } : {}) }).lean();
    if (dup) return { error: `A category called "${dup.title}" already exists` };
    const data = { title, slug };
    if (body.order !== undefined && body.order !== null && body.order !== "") {
        const order = Number(body.order);
        if (!Number.isInteger(order) || order < 0 || order > 100000) return { error: "Order must be a whole number (0 or more)" };
        data.order = order;
    }
    return { data };
}

exports.create_category = async (req, res) => {
    try {
        const v = await categoryInput(req.body);
        if (v.error) return res.status(400).json({ success: 0, message: v.error, data: null });
        if (v.data.order === undefined) {
            const last = await PrescriptionCategory.findOne().sort({ order: -1 }).select("order").lean();
            v.data.order = (last?.order ?? 0) + 1;
        }
        const resp = await PrescriptionCategory.create(v.data);
        return res.json({ success: 1, message: "Category created", data: resp });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Server error", data: null });
    }
}
exports.update_category = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isId(id)) return res.status(400).json({ success: 0, message: "Invalid id", data: null });
        const v = await categoryInput(req.body, id);
        if (v.error) return res.status(400).json({ success: 0, message: v.error, data: null });
        const resp = await PrescriptionCategory.findOneAndUpdate({ _id: id }, { $set: v.data }, { new: true });
        if (!resp) return res.status(404).json({ success: 0, message: "Category not found", data: null });
        return res.json({ success: 1, message: "Category updated", data: resp });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Server error", data: null });
    }
}
exports.delete_category = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isId(id)) return res.status(400).json({ success: 0, message: "Invalid id", data: null });
        const used = await Prescription.countDocuments({ category: id });
        if (used) {
            return res.status(409).json({ success: 0, message: `This category is used by ${used} prescription(s) and can't be deleted. Rename it instead.`, data: { used } });
        }
        const resp = await PrescriptionCategory.deleteOne({ _id: id });
        if (!resp.deletedCount) return res.status(404).json({ success: 0, message: "Category not found", data: null });
        return res.json({ success: 1, message: "Category deleted", data: resp });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Server error", data: null });
    }
}
/**
 * GET /prescription/category?keyword=&page=&perPage=
 * Without page/perPage: the full list (apps and the doctor panel use this).
 * Each row has `used` = number of prescriptions in that category.
 */
exports.get_category = async (req, res) => {
    try {
        const filter = {};
        if (req.query.keyword) filter.title = { $regex: escapeRegex(String(req.query.keyword).slice(0, 100)), $options: "i" };
        if (req.query.id && isId(req.query.id)) filter._id = req.query.id;
        const paged = req.query.page !== undefined || req.query.perPage !== undefined;
        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const perPage = Math.min(Math.max(parseInt(req.query.perPage, 10) || 25, 1), 100);
        let q = PrescriptionCategory.find(filter).sort({ order: 1, title: 1 }).lean();
        if (paged) q = q.skip((page - 1) * perPage).limit(perPage);
        const [rows, totalDocs] = await Promise.all([q, paged ? PrescriptionCategory.countDocuments(filter) : Promise.resolve(0)]);
        const counts = await Prescription.aggregate([
            { $match: { category: { $in: rows.map((r) => r._id) } } },
            { $group: { _id: "$category", n: { $sum: 1 } } },
        ]);
        const used = new Map(counts.map((c) => [String(c._id), c.n]));
        const data = rows.map((r) => ({ ...r, used: used.get(String(r._id)) || 0 }));
        const out = { success: 1, message: "List of Category", data };
        if (paged) out.pagination = { page, perPage, totalPages: Math.ceil(totalDocs / perPage), totalDocs };
        return res.json(out);
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Server error", data: [] });
    }
}
exports.write_perscription = async (req, res) => {
    const { category, text, user } = req.body;
    if (!['Doctor', 'Admin'].includes(req.user.role)) {
        return res.status(403).json({ success: 0, message: "Only doctors can write prescriptions" });
    }
    if (!isId(category) || !isId(user) || !text) {
        return res.status(400).json({ success: 0, message: "category, user and text are required" });
    }
    const checkCategory = await PrescriptionCategory.findOne({ _id: category });
    if (!checkCategory) {
        return res.json({ success: 0, message: "Invalid cateogry" });
    }
    const findUser = await User.findOne({ _id: user });
    if (!findUser) {
        return res.json({ success: 0, message: "patient not found" });
    }
    const data = { category, user, text, doctor: req.user._id };
    const resp = await Prescription.create(data);
    return res.json({ success: 1, message: "Prescription created successfully", data: resp })
}
exports.delete_perscription = async (req, res) => {
    const { id } = req.params;
    if (!isId(id)) return res.status(400).json({ success: 0, message: "Invalid id" });
    const q = { _id: id };
    if (req.user.role !== 'Admin') q.doctor = req.user._id; // only the author can delete
    const resp = await Prescription.deleteOne(q);
    if (!resp.deletedCount) return res.status(404).json({ success: 0, message: "Prescription not found" });
    return res.json({ success: 1, message: "Prescription deleted successfull", data: resp });
}
exports.update_perscription = async (req, res) => {
    const { category, text, user } = req.body;
    const { id } = req.params;
    if (!isId(id) || !isId(category) || !isId(user)) return res.status(400).json({ success: 0, message: "Invalid data" });
    const q = { _id: id };
    if (req.user.role !== 'Admin') q.doctor = req.user._id;
    if (!(await Prescription.exists(q))) return res.status(404).json({ success: 0, message: "Prescription not found" });
    const checkCategory = await PrescriptionCategory.findOne({ _id: category });
    if (!checkCategory) {
        return res.json({ success: 0, message: "Invalid cateogry" });
    }
    const findUser = await User.findOne({ _id: user });
    if (!findUser) {
        return res.json({ success: 0, message: "patient not found" });
    }
    const data = { category, user, text };
    const resp = await Prescription.findOneAndUpdate(q, { $set: data }, { new: true });
    return res.json({ success: 1, message: "Prescription updated successfully", data: resp })
}
exports.get_perscription = async (req, res) => {
    try {
        const { user, doctor } = req.query;
        const userId = req.user._id;
        const role = req.user.role;
        const fdata = {};
        if (user && isId(user)) {
            fdata['user'] = user
        }
        if (doctor && isId(doctor)) {
            fdata['doctor'] = doctor;
        }
        // row level security always wins
        if (role == "User") {
            fdata['user'] = userId
        }
        if (role == "Doctor") {
            fdata['doctor'] = userId
        }
        const resp = await Prescription.find(fdata).populate({
            path: 'doctor',
            select: 'custom_request_id name mobile gender dob address role profile_image'
        }).populate({
            path: "user",
            select: 'custom_request_id name mobile gender dob address role profile_image'
        })
        return res.json({ success: 1, message: "List of prescriptions", data: resp });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error" })
    }
}