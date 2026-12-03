/**
 * One response shape for every endpoint:
 * { success: 1|0, message: string, data: any, pagination?: { page, perPage, totalPages, totalDocs } }
 */
const ok = (res, data = null, message = 'Success', extra = {}) =>
    res.status(extra.status || 200).json({ success: 1, message, data, ...(extra.pagination ? { pagination: extra.pagination } : {}) });

const fail = (res, message = 'Something went wrong', status = 400, data = null) =>
    res.status(status).json({ success: 0, message, data });

/** Never leak stack traces / driver errors to clients. */
const serverError = (res, err) => {
    console.error(err);
    return res.status(500).json({ success: 0, message: 'Internal server error', data: null });
};

const getPaging = (query, defPerPage = 10, maxPerPage = 100) => {
    const page = Math.max(parseInt(query.page, 10) || 1, 1);
    const perPage = Math.min(Math.max(parseInt(query.perPage ?? query.limit, 10) || defPerPage, 1), maxPerPage);
    return { page, perPage, skip: (page - 1) * perPage };
};

const buildPagination = (page, perPage, totalDocs) => ({
    page,
    perPage,
    totalPages: Math.max(Math.ceil(totalDocs / perPage), 1),
    totalDocs,
});

const escapeRegex = (s = '') => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 100);

module.exports = { ok, fail, serverError, getPaging, buildPagination, escapeRegex };
