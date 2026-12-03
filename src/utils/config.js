// Central place for secrets/config. Everything sensitive must come from .env
require('dotenv').config();

const SECRET_KEY = process.env.SECRET_KEY;
if (!SECRET_KEY || SECRET_KEY.length < 16) {
    // Refuse to boot with a missing/weak JWT secret instead of silently using a hard-coded one.
    throw new Error('SECRET_KEY is missing or too short in .env (min 16 chars).');
}

module.exports = {
    SECRET_KEY,
    MONGO_URL: process.env.MONGO_URL,
    // NOTE: the old server always listened on 6887 and ignored PORT, so APP_PORT is used to keep that behaviour
    PORT: parseInt(process.env.APP_PORT || '6887', 10),
    // Comma separated list of allowed browser origins, e.g. https://admin.softhear.in,https://doctor.softhear.in
    CORS_ORIGINS: (process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean),
    // Panel (email/password) tokens
    PANEL_TOKEN_TTL: process.env.PANEL_TOKEN_TTL || '7d',
    // Keep returning OTP in API response only while no SMS gateway is wired up.
    OTP_IN_RESPONSE: (process.env.OTP_IN_RESPONSE ?? 'true') === 'true',
    SSL_KEY_PATH: process.env.SSL_KEY_PATH || '/etc/letsencrypt/live/packarts.in/privkey.pem',
    SSL_CERT_PATH: process.env.SSL_CERT_PATH || '/etc/letsencrypt/live/packarts.in/fullchain.pem',
    USE_HTTPS: (process.env.USE_HTTPS ?? 'true') === 'true',
};
