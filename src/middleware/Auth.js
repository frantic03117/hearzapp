const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Admin = require('../models/Admin');
const { SECRET_KEY } = require('../utils/config');

/**
 * Resolves the account behind a token.
 *  - { user: { _id }, type: 'admin' } -> Admin collection
 *  - { user: { _id } }                -> User collection (app users, doctors, clinics)
 *    old admin tokens (issued before the Admin collection existed) are mapped via legacy_user_id
 */
async function resolveAccount(decode) {
    const id = decode?.user?._id;
    if (!id) return null;
    if (decode.type === 'admin') {
        const admin = await Admin.findOne({ _id: id, is_active: true });
        if (admin) admin.is_admin = true;
        return admin;
    }
    const user = await User.findOne({ _id: id });
    if (user) {
        // people added by someone else ("test for others") have no role: they are normal users,
        // otherwise the `role === 'User'` limits would not apply to them
        if (!user.role) user.role = 'User';
        return user;
    }
    const legacyAdmin = await Admin.findOne({ legacy_user_id: id, is_active: true });
    if (legacyAdmin) legacyAdmin.is_admin = true;
    return legacyAdmin;
}

async function Auth(req, res, next) {
    const authorization = req.headers.authorization;
    if (!authorization || !authorization.startsWith('Bearer ')) {
        return res.status(401).json({ success: 0, message: 'No Authorization Header', data: null });
    }
    try {
        const token = authorization.slice(7).trim();
        if (!token) {
            return res.status(401).json({ success: 0, message: 'Invalid Token Format', data: null });
        }
        const decode = jwt.verify(token, SECRET_KEY, { algorithms: ['HS256'] });
        const account = await resolveAccount(decode);
        if (!account) {
            return res.status(401).json({ success: 0, message: 'User not found', data: null });
        }
        if (account.is_deleted) {
            return res.status(401).json({ success: 0, message: 'User Account deleted', data: null });
        }
        // Admin docs also expose .role ('Admin' | 'SubAdmin' | 'Employee'), so existing role checks keep working
        req.user = account;
        next();
    } catch (error) {
        if (error instanceof jwt.TokenExpiredError) {
            return res.status(401).json({ success: 0, message: 'Session Expired', data: null });
        }
        if (error instanceof jwt.JsonWebTokenError) {
            return res.status(401).json({ success: 0, message: 'Invalid Token', data: null });
        }
        console.error(error);
        return res.status(500).json({ success: 0, message: 'Internal server error', data: null });
    }
}

/** Attach req.user when a valid token is present, but never block the request. */
async function OptionalAuth(req, res, next) {
    const authorization = req.headers.authorization;
    if (!authorization || !authorization.startsWith('Bearer ')) return next();
    try {
        const decode = jwt.verify(authorization.slice(7).trim(), SECRET_KEY, { algorithms: ['HS256'] });
        const account = await resolveAccount(decode);
        if (account && !account.is_deleted) req.user = account;
    } catch (_) { /* treat as anonymous */ }
    next();
}

/** Role guard. Use after Auth: router.get('/x', Auth, allowRoles('Admin','Doctor'), handler) */
const allowRoles = (...roles) => (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
        return res.status(403).json({ success: 0, message: 'You are not allowed to perform this action', data: null });
    }
    next();
};

module.exports = { Auth, OptionalAuth, allowRoles };
