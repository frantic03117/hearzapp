/**
 * Dependency-free security middleware (no extra npm packages required).
 */

// Basic hardening headers (subset of helmet)
function securityHeaders(req, res, next) {
    res.removeHeader('X-Powered-By');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    next();
}

// Removes keys starting with "$" or containing "." from body/query/params (NoSQL operator injection,
// e.g. { "email": { "$ne": null }, "password": { "$ne": null } } login bypass).
function clean(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 10) return obj;
    for (const key of Object.keys(obj)) {
        if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
            delete obj[key];
        } else {
            clean(obj[key], depth + 1);
        }
    }
    return obj;
}
function mongoSanitize(req, res, next) {
    if (req.body) clean(req.body);
    if (req.params) clean(req.params);
    if (req.query) {
        // Express 4 query object is mutable
        clean(req.query);
    }
    next();
}

// Tiny in-memory rate limiter (per IP + route). Good enough for a single Node process.
function rateLimit({ windowMs = 15 * 60 * 1000, max = 20, message = 'Too many requests, please try again later.' } = {}) {
    const hits = new Map();
    setInterval(() => {
        const now = Date.now();
        for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    }, windowMs).unref();
    return (req, res, next) => {
        const key = `${req.ip}:${req.baseUrl}${req.path}`;
        const now = Date.now();
        const entry = hits.get(key) || { count: 0, reset: now + windowMs };
        if (entry.reset < now) { entry.count = 0; entry.reset = now + windowMs; }
        entry.count += 1;
        hits.set(key, entry);
        if (entry.count > max) {
            res.setHeader('Retry-After', Math.ceil((entry.reset - now) / 1000));
            return res.status(429).json({ success: 0, message, data: null });
        }
        next();
    };
}

// Final error handler: never leak stacks to clients (multer errors etc.)
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
    console.error(err);
    const isUpload = err && (err.name === 'MulterError' || /Only .* files are allowed/i.test(err.message || ''));
    if (isUpload) return res.status(400).json({ success: 0, message: err.message, data: null });
    if (err && err.type === 'entity.too.large') return res.status(413).json({ success: 0, message: 'Payload too large', data: null });
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ success: 0, message: 'Invalid JSON body', data: null });
    return res.status(500).json({ success: 0, message: 'Internal server error', data: null });
}

module.exports = { securityHeaders, mongoSanitize, rateLimit, errorHandler };
