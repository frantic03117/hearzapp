const mongoose = require("mongoose");
const Setting = require("../models/Setting");
const { escapeRegex, buildPagination } = require("../utils/response");

const makeSlug = (title = "") => String(title)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');

const isId = (v) => mongoose.Types.ObjectId.isValid(v);
const EDITABLE = ['parent', 'title', 'type', 'media_value', 'short_description', 'description', 'isActive'];

function pick(body) {
    const data = {};
    for (const k of EDITABLE) {
        if (body[k] === undefined) continue;
        let v = body[k];
        if (k === 'parent') v = v && isId(v) ? v : null;
        else if (k === 'isActive') v = v === true || v === 'true';
        else v = String(v).trim().slice(0, k === 'description' ? 20000 : 500);
        data[k] = v;
    }
    return data;
}

exports.create_setting = async (req, res) => {
    try {
        const data = pick(req.body);
        if (!data.type) return res.status(400).json({ success: 0, message: "Type is required", data: null });
        if (!data.media_value && !data.title) return res.status(400).json({ success: 0, message: "Value or title is required", data: null });
        data.slug = makeSlug(data.media_value || data.title);
        if (req.file) data.file = req.file.path;
        const exists = await Setting.exists({ type: data.type, slug: data.slug, parent: data.parent ?? null });
        if (exists) return res.status(409).json({ success: 0, message: "This value already exists for this type", data: null });
        const resp = await Setting.create(data);
        return res.status(201).json({ success: 1, message: "Created successfully", data: resp });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
}

/**
 * GET /setting
 *   filters : type (comma separated), keyword, parent, id, title, media_value, isActive=true|false
 *   paging  : page & perPage -> paginated response. Without them the full list is returned
 *             (the mobile app relies on that), still in the same { success, message, data, pagination } shape.
 */
exports.get_setting = async (req, res) => {
    try {
        const { id, type, title, media_value, parent, keyword, isActive } = req.query;
        const fdata = {};
        if (type) fdata.type = { $in: String(type).split(',').map(s => s.trim()).filter(Boolean) };
        if (id) {
            if (!isId(id)) return res.status(400).json({ success: 0, message: "Invalid id", data: [] });
            fdata._id = id;
        }
        if (title) fdata.title = String(title);
        if (parent) {
            if (!isId(parent)) return res.status(400).json({ success: 0, message: "Invalid parent", data: [] });
            fdata.parent = parent;
        }
        if (media_value) fdata.media_value = String(media_value);
        if (isActive === 'true' || isActive === 'false') fdata.isActive = isActive === 'true';
        if (keyword) {
            const kw = escapeRegex(keyword);
            fdata.$or = [
                { title: { $regex: kw, $options: 'i' } },
                { media_value: { $regex: kw, $options: 'i' } },
                { type: { $regex: kw, $options: 'i' } },
            ];
        }

        const paged = req.query.page !== undefined || req.query.perPage !== undefined;
        const totalDocs = await Setting.countDocuments(fdata);
        let query = Setting.find(fdata).sort(paged ? { type: 1, createdAt: -1 } : { createdAt: 1 });
        // The panel shows the parent's name. The app compares `parent` with an id, so the full list keeps the plain id
        // (an object here hid the "View Difficulties" list).
        if (paged) query = query.populate('parent', 'title media_value type');
        let page = 1, perPage = totalDocs || 1;
        if (paged) {
            page = Math.max(parseInt(req.query.page, 10) || 1, 1);
            perPage = Math.min(Math.max(parseInt(req.query.perPage, 10) || 10, 1), 500);
            query = query.skip((page - 1) * perPage).limit(perPage);
        }
        const resp = await query.lean();
        return res.json({ success: 1, message: "Fetched successfully", data: resp, pagination: buildPagination(page, perPage, totalDocs) });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: [] });
    }
}

exports.delete_setting = async (req, res) => {
    try {
        if (!isId(req.params.id)) return res.status(400).json({ success: 0, message: "Invalid id", data: null });
        const children = await Setting.countDocuments({ parent: req.params.id });
        if (children) return res.status(409).json({ success: 0, message: `Delete or move its ${children} child value(s) first`, data: null });
        const resp = await Setting.deleteOne({ _id: req.params.id });
        if (!resp.deletedCount) return res.status(404).json({ success: 0, message: "Not found", data: null });
        return res.json({ success: 1, message: "Deleted successfully", data: null });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
}

exports.update_setting = async (req, res) => {
    try {
        if (!isId(req.params.id)) return res.status(400).json({ success: 0, message: "Invalid id", data: null });
        const data = pick(req.body);
        if (data.parent && String(data.parent) === String(req.params.id)) {
            return res.status(400).json({ success: 0, message: "A value cannot be its own parent", data: null });
        }
        if (data.media_value || data.title) data.slug = makeSlug(data.media_value || data.title);
        if (req.file) data.file = req.file.path;
        const resp = await Setting.findOneAndUpdate({ _id: req.params.id }, { $set: data }, { new: true });
        if (!resp) return res.status(404).json({ success: 0, message: "Not found", data: null });
        return res.json({ success: 1, message: "Updated successfully", data: resp });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
}

exports.update_activation = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isId(id)) return res.status(400).json({ success: 0, message: "Invalid id", data: null });
        const findSetting = await Setting.findById(id);
        if (!findSetting) return res.status(404).json({ success: 0, message: "Not found", data: null });
        findSetting.isActive = !findSetting.isActive;
        await findSetting.save();
        return res.json({ success: 1, message: "Updated successfully", data: { id: findSetting._id, isActive: findSetting.isActive } });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
};

exports.getTypes = async (req, res) => {
    const resp = await Setting.distinct("type");
    return res.json({ success: 1, message: "Setting types", data: resp.filter(Boolean).sort() });
}
