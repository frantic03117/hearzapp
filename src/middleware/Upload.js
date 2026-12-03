const multer = require("multer");
const path = require("path");
const crypto = require("crypto");

// Allowed: images + pdf (documents, certificates, banners, settings icons)
const ALLOWED_EXT = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg", ".pdf"];

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/')
    },
    // Never trust the client file name (path traversal / overwriting files)
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase();
        cb(null, `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`)
    },
});

const fileFilter = (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) {
        return cb(new Error(`Only ${ALLOWED_EXT.join(', ')} files are allowed!`), false);
    }
    cb(null, true);
};

const store = multer({ storage, fileFilter, limits: { fileSize: 20 * 1024 * 1024, files: 10 } });

module.exports = store;
