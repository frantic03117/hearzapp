const crypto = require('crypto');

const PREFIX = 'scrypt$';

function isHashed(value) {
    return typeof value === 'string' && value.startsWith(PREFIX);
}

function hashPassword(plain) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(String(plain), salt, 64).toString('hex');
    return `${PREFIX}${salt}$${hash}`;
}

/**
 * Verifies a password. Supports legacy plain-text values still in the DB
 * (they get upgraded to a hash on next successful login by the caller).
 */
function verifyPassword(plain, stored) {
    if (!stored || typeof plain !== 'string') return false;
    if (isHashed(stored)) {
        const [, salt, hash] = stored.split('$');
        const test = crypto.scryptSync(plain, salt, 64);
        const known = Buffer.from(hash, 'hex');
        return known.length === test.length && crypto.timingSafeEqual(known, test);
    }
    const a = Buffer.from(String(stored));
    const b = Buffer.from(plain);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { hashPassword, verifyPassword, isHashed };
