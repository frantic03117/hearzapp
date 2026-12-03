// Makes Express 4 forward rejected promises from async route handlers to the error handler
// (otherwise an exception in an async controller without try/catch hangs the request / crashes the process).
const Layer = require('express/lib/router/layer');
const original = Layer.prototype.handle_request;
Layer.prototype.handle_request = function (req, res, next) {
    const fn = this.handle;
    if (fn.length > 3) return original.call(this, req, res, next);
    try {
        const ret = fn(req, res, next);
        if (ret && typeof ret.catch === 'function') ret.catch(next);
    } catch (err) {
        next(err);
    }
};
