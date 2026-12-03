const mongoose = require("mongoose");
const VariantKey = require("../models/VariantKey");
const { escapeRegex, buildPagination } = require("../utils/response");

/**
 * Form keys = configurable fields of a form, e.g. form "Variant" -> product specification fields
 * (key "batteryLife", label "Battery life", type text | number | select).
 * For type "select" the options are the Settings whose `type` equals the key.
 */
const TYPES = ['text', 'number', 'select'];
const isId = (v) => mongoose.Types.ObjectId.isValid(v);

function validate(body) {
    const missing = ['form', 'label', 'key', 'type'].filter((f) => !body[f] || !String(body[f]).trim());
    if (missing.length) return `Missing required field(s): ${missing.join(", ")}`;
    if (!/^[A-Za-z][A-Za-z0-9_]{0,49}$/.test(String(body.key).trim())) return "Key must start with a letter and contain only letters, numbers or _";
    if (!TYPES.includes(String(body.type))) return `Type must be one of ${TYPES.join(", ")}`;
    return null;
}

const clean = (body) => ({
    form: String(body.form).trim().slice(0, 50),
    label: String(body.label).trim().slice(0, 100),
    key: String(body.key).trim(),
    type: String(body.type),
    ...(body.order !== undefined && body.order !== '' && !isNaN(Number(body.order)) ? { order: Number(body.order) } : {}),
});

exports.createKey = async (req, res) => {
    try {
        const error = validate(req.body);
        if (error) return res.status(400).json({ success: 0, message: error, data: null });
        const data = clean(req.body);
        if (await VariantKey.exists({ form: data.form, key: data.key })) {
            return res.status(409).json({ success: 0, message: `Key "${data.key}" already exists in form "${data.form}"`, data: null });
        }
        if (data.order === undefined) {
            const lastKey = await VariantKey.findOne({ form: data.form }).sort("-order");
            data.order = lastKey?.order ? lastKey.order + 1 : 1;
        }
        const variantKey = await VariantKey.create(data);
        return res.status(201).json({ success: 1, message: "Form key created successfully", data: variantKey });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
};

exports.updateKey = async (req, res) => {
    try {
        if (!isId(req.params.id)) return res.status(400).json({ success: 0, message: "Invalid id", data: null });
        const error = validate(req.body);
        if (error) return res.status(400).json({ success: 0, message: error, data: null });
        const data = clean(req.body);
        if (await VariantKey.exists({ form: data.form, key: data.key, _id: { $ne: req.params.id } })) {
            return res.status(409).json({ success: 0, message: `Key "${data.key}" already exists in form "${data.form}"`, data: null });
        }
        const updated = await VariantKey.findByIdAndUpdate(req.params.id, { $set: data }, { new: true, runValidators: true });
        if (!updated) return res.status(404).json({ success: 0, message: "Form key not found", data: null });
        return res.json({ success: 1, message: "Form key updated successfully", data: updated });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
};

exports.deleteKey = async (req, res) => {
    try {
        if (!isId(req.params.id)) return res.status(400).json({ success: 0, message: "Invalid id", data: null });
        const deleted = await VariantKey.findByIdAndDelete(req.params.id);
        if (!deleted) return res.status(404).json({ success: 0, message: "Form key not found", data: null });
        return res.json({ success: 1, message: "Form key deleted successfully", data: null });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
};

/**
 * GET /form-keys?form=&keyword=&page=&perPage=
 * With page/perPage -> { success, message, data, pagination }.
 * Without them the old plain array is returned, because existing app/admin screens read it that way.
 */
exports.getKeys = async (req, res) => {
    try {
        const { id, form, label, key, keyword, type } = req.query;
        const fdata = {};
        if (id) {
            if (!isId(id)) return res.status(400).json({ success: 0, message: "Invalid id", data: [] });
            fdata._id = id;
        }
        if (form) fdata.form = String(form);
        if (label) fdata.label = String(label);
        if (key) fdata.key = String(key);
        if (type && TYPES.includes(type)) fdata.type = type;
        if (keyword) {
            const kw = escapeRegex(keyword);
            fdata.$or = [{ label: { $regex: kw, $options: 'i' } }, { key: { $regex: kw, $options: 'i' } }, { form: { $regex: kw, $options: 'i' } }];
        }
        const paged = req.query.page !== undefined || req.query.perPage !== undefined;
        if (!paged) {
            const keys = await VariantKey.find(fdata).sort({ order: 1 });
            return res.json(keys);
        }
        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const perPage = Math.min(Math.max(parseInt(req.query.perPage, 10) || 10, 1), 200);
        const [totalDocs, keys] = await Promise.all([
            VariantKey.countDocuments(fdata),
            VariantKey.find(fdata).sort({ form: 1, order: 1 }).skip((page - 1) * perPage).limit(perPage).lean(),
        ]);
        return res.json({ success: 1, message: "List of form keys", data: keys, pagination: buildPagination(page, perPage, totalDocs) });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: [] });
    }
};

exports.getForms = async (req, res) => {
    const forms = await VariantKey.distinct("form");
    return res.json({ success: 1, message: "Forms", data: forms.filter(Boolean).sort() });
};
