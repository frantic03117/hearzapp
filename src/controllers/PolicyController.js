const mongoose = require('mongoose');
const PolicyModel = require('../models/Policy');
const { escapeRegex, buildPagination } = require('../utils/response');

const isId = (v) => mongoose.Types.ObjectId.isValid(v);
const toUrl = (title) => String(title).toLowerCase().trim().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-');

// Strip active content from the HTML written in the admin editor (it is rendered inside the app)
const sanitizeHtml = (html = '') => String(html)
    .replace(/<\s*(script|style|iframe|object|embed|form|input|button|meta|link)[\s\S]*?(<\s*\/\s*\1\s*>|\/?>)/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(['"])\s*(javascript|vbscript|data):[^'"]*\2/gi, '$1="#"')
    .slice(0, 200000);

/** POST /policy  – create, or update when policy_id is sent (kept for the existing admin/app calls) */
const _create = async (req, res) => {
    try {
        const { policy_id } = req.body;
        const title = String(req.body.title ?? '').trim();
        if (title.length < 2) return res.status(400).json({ errors: [{ title: "Title is required" }], data: null, success: 0, message: "Title is required" });
        const description = sanitizeHtml(req.body.description ?? '');
        const version = String(req.body.version ?? '').trim().slice(0, 20) || '1.0';
        let effective_from = null;
        if (req.body.effective_from) {
            effective_from = new Date(req.body.effective_from);
            if (isNaN(effective_from)) return res.status(400).json({ errors: [], data: null, success: 0, message: "Invalid effective from date" });
        }
        const is_active = req.body.is_active === undefined ? true : req.body.is_active === true || req.body.is_active === 'true';
        const url = toUrl(req.body.url || title);
        if (!url) return res.status(400).json({ errors: [], data: null, success: 0, message: "Invalid title" });

        if (policy_id) {
            if (!isId(policy_id)) return res.status(400).json({ errors: [], data: null, success: 0, message: "Invalid policy id" });
            if (await PolicyModel.exists({ url, _id: { $ne: policy_id } })) {
                return res.status(409).json({ errors: [{ title: "Policy already exists for this title." }], data: null, success: 0, message: "A policy with this title already exists" });
            }
            const policy = await PolicyModel.findOneAndUpdate(
                { _id: policy_id },
                { $set: { url, title, description, version, effective_from, is_active } },
                { new: true }
            );
            if (!policy) return res.status(404).json({ errors: [], data: null, success: 0, message: "Policy not found" });
            return res.json({ errors: [], data: policy, success: 1, message: "Policy updated successfully" });
        }

        if (await PolicyModel.exists({ url })) {
            return res.status(409).json({ errors: [{ title: "Policy already exists for this title." }], data: null, success: 0, message: "A policy with this title already exists" });
        }
        const savedData = await PolicyModel.create({ title, url, description, version, effective_from, is_active });
        return res.status(201).json({ errors: [], data: savedData, success: 1, message: "Policy created successfully" });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ errors: [], success: 0, message: "Internal server error", data: null });
    }
};

/** GET /policy?url=&id=&keyword=&page=&perPage=  (without page the full list is returned) */
const get_policies = async (req, res) => {
    try {
        const { url, id, keyword, is_active } = req.query;
        const fdata = {};
        if (url) fdata.url = String(url);
        if (id) {
            if (!isId(id)) return res.status(400).json({ errors: [], data: [], success: 0, message: "Invalid id" });
            fdata._id = id;
        }
        if (is_active === 'true' || is_active === 'false') fdata.is_active = is_active === 'true';
        if (keyword) fdata.title = { $regex: escapeRegex(keyword), $options: 'i' };
        const paged = req.query.page !== undefined || req.query.perPage !== undefined;
        const totalDocs = await PolicyModel.countDocuments(fdata);
        let page = 1, perPage = totalDocs || 1;
        let query = PolicyModel.find(fdata).sort({ title: 1 });
        if (paged) {
            page = Math.max(parseInt(req.query.page, 10) || 1, 1);
            perPage = Math.min(Math.max(parseInt(req.query.perPage, 10) || 10, 1), 100);
            query = query.skip((page - 1) * perPage).limit(perPage);
        }
        const items = await query.lean();
        return res.json({ errors: [], data: items, success: 1, message: "List of Policies", pagination: buildPagination(page, perPage, totalDocs) });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ errors: [], data: [], success: 0, message: "Internal server error" });
    }
}
const get_policy = async (req, res) => {
    const items = await PolicyModel.findOne({ url: String(req.params.url) });
    return res.json({ errors: [], data: items, success: 1, message: "Policy Data" });
}
const get_policy_by_id = async (req, res) => {
    if (!isId(req.params.id)) return res.status(400).json({ errors: [], data: null, success: 0, message: "Invalid id" });
    const items = await PolicyModel.findOne({ _id: req.params.id });
    return res.json({ errors: [], data: items, success: 1, message: "Policy Data" });
}
const delete_policy = async (req, res) => {
    if (!isId(req.params.id)) return res.status(400).json({ errors: [], data: null, success: 0, message: "Invalid id" });
    const items = await PolicyModel.deleteOne({ _id: req.params.id });
    if (!items.deletedCount) return res.status(404).json({ errors: [], data: null, success: 0, message: "Policy not found" });
    return res.json({ errors: [], data: null, success: 1, message: "Policy deleted" });
}
module.exports = {
    _create, get_policies, get_policy, get_policy_by_id, delete_policy
}
