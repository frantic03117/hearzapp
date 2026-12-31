require('dotenv').config();
process.env.TZ = "Asia/Kolkata";
require('./src/utils/asyncErrors'); // async controller errors -> error handler
const express = require('express')
const app = express();
const swaggerUi = require("swagger-ui-express");
// hand-written OpenAPI spec with every endpoint and its required / optional fields
const swaggerDocument = require("./src/docs/openapi");
const mongoose = require('mongoose');
const path = require('path');
const https = require('https');
const http = require('http');
const fs = require('fs');
const cors = require('cors');
const config = require('./src/utils/config');
const { Auth, allowRoles } = require('./src/middleware/Auth');
const { securityHeaders, mongoSanitize, errorHandler } = require('./src/middleware/Security');
// ---------- Database (credentials now live in .env -> MONGO_URL)
if (!config.MONGO_URL) {
    throw new Error('MONGO_URL is missing in .env');
}
mongoose.set('strictQuery', true);
mongoose.connect(config.MONGO_URL);
const database = mongoose.connection;
database.on('error', (error) => {
    console.log('MongoDB connection error:', error.message);
});
database.once('connected', () => {
    console.log('Database connected');
    require('./src/services/payments').startJobs(); // releases times that were not paid
});
// ---------- Server (HTTPS when certificates are configured)
let server;
if (config.USE_HTTPS) {
    const options = {
        key: fs.readFileSync(config.SSL_KEY_PATH, 'utf-8'),
        cert: fs.readFileSync(config.SSL_CERT_PATH, 'utf-8'),
    };
    server = https.createServer(options, app);
} else {
    server = http.createServer(app);
}

// ---------- Security middleware
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(securityHeaders);
app.use(cors({
    origin: (origin, cb) => {
        // mobile apps / server-to-server calls send no Origin header
        if (!origin || config.CORS_ORIGINS.length === 0 || config.CORS_ORIGINS.includes(origin)) return cb(null, true);
        return cb(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
}));
if (config.CORS_ORIGINS.length === 0) {
    console.warn('[security] CORS_ORIGINS not set in .env - every browser origin is allowed.');
}
app.use(express.json({
    limit: '1mb',
    // Razorpay signs the exact bytes of a webhook
    verify: (req, res, buf) => { if (req.originalUrl.startsWith('/api/v1/payment/webhook')) req.rawBody = Buffer.from(buf); },
}));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(mongoSanitize);

// Swagger only outside production (or when explicitly enabled)
if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_SWAGGER === 'true') {
    app.get("/api-docs.json", (req, res) => res.json(swaggerDocument));
    app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerDocument, {
        customSiteTitle: "SoftHear API",
        swaggerOptions: { persistAuthorization: true, docExpansion: "none", filter: true, tryItOutEnabled: true },
    }));
}

app.use(express.static(path.join(__dirname, 'public')));
// Uploaded files: never executed / rendered as active content
app.use('/uploads', express.static('uploads', {
    dotfiles: 'deny',
    index: false,
    setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    },
}));

// Content-management resources: reading is public, every write needs an Admin/SubAdmin/Employee token
const STAFF = ['Admin', 'SubAdmin', 'Employee'];
const adminWrite = (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
    return Auth(req, res, () => allowRoles(...STAFF)(req, res, next));
};
// suggestion attempts are made by app users
const adminWriteExceptAttempts = (req, res, next) => (req.path.startsWith('/attempt') ? next() : adminWrite(req, res, next));

const userroutes = require('./src/routes/UserRoutes');
const doctorroutes = require('./src/routes/DoctorRoutes');
const specializationroutes = require('./src/routes/SpecializationRoutes');
const blogroutes = require('./src/routes/BlogRoutes');
const videoRoutes = require('./src/routes/VideoRoutes');
const prescription = require('./src/routes/PrescriptionRoutes');
const slotroutes = require('./src/routes/SlotRoutes');
const bookingRoutes = require('./src/routes/BookingRoutes');
const faqroutes = require('./src/routes/FaqRoutes');
const agoraRoutes = require('./src/routes/AgoraRoutes');
const categoryRoutes = require('./src/routes/CategoryRoutes');
const productroutes = require('./src/routes/ProductRoutes');
const cartRoutes = require('./src/routes/CartRoutes');
const promoRoutes = require('./src/routes/PromoRoutes');
const policyRoutes = require('./src/routes/PolicyRoutes');
const clinicroutes = require('./src/routes/clinicRoutes');
const orderroutes = require('./src/routes/OrderRoutes');
const bannerroutes = require('./src/routes/BannerRoute');
const adminroutes = require('./src/routes/AdminRoutes');
const settingroutes = require('./src/routes/SettingRoutes');
const tqroutes = require('./src/routes/testQuestionRoutes');
const servicePagerouter = require('./src/routes/ServicePageRoute');
const medicalRoute = require('./src/routes/medicaltestRoutes');
const vkeyroute = require('./src/routes/VariantKeyRoutes');
const vroutes = require('./src/routes/VoucherRoutes');
const testAttempt = require('./src/routes/TestAttemptRoute');
const suggestRoute = require('./src/routes/SuggestionQuestionRoute');
const queryRoute = require('./src/routes/queryRoute');
const notificationRoutes = require('./src/routes/NotificationRoutes');
const paymentRoutes = require('./src/routes/PaymentRoutes');
const speechReportRoutes = require('./src/routes/SpeechReportRoutes');
const doctorPanelRoutes = require('./src/routes/DoctorPanelRoutes');

app.use('/api/v1/user', userroutes);
app.use('/api/v1/doctor', doctorroutes);
app.use('/api/v1/admin', adminroutes);
app.use('/api/v1/specialization', adminWrite, specializationroutes);
app.use('/api/v1/blog', adminWrite, blogroutes);
app.use('/api/v1/video', adminWrite, videoRoutes);
app.use('/api/v1/prescription', prescription);
app.use('/api/v1/booking', bookingRoutes);
app.use('/api/v1/slot', slotroutes);
app.use('/api/v1/faq', adminWrite, faqroutes);
app.use('/api/v1/agora', agoraRoutes);
app.use('/api/v1/category', adminWrite, categoryRoutes);
app.use('/api/v1/product', adminWrite, productroutes);
app.use('/api/v1/cart', cartRoutes);
app.use('/api/v1/promo', adminWrite, promoRoutes);
app.use('/api/v1/policy', adminWrite, policyRoutes);
app.use('/api/v1/clinic', clinicroutes);
app.use('/api/v1/order', orderroutes);
app.use('/api/v1/banner', adminWrite, bannerroutes);
app.use('/api/v1/setting', adminWrite, settingroutes);
app.use('/api/v1/test-question', tqroutes);
app.use('/api/v1/service-page', adminWrite, servicePagerouter);
app.use('/api/v1/ear-test', medicalRoute);
app.use('/api/v1/form-keys', adminWrite, vkeyroute);
app.use('/api/v1/voucher', vroutes);
app.use('/api/v1/test-attempt', testAttempt);
app.use('/api/v1/suggestion', adminWriteExceptAttempts, suggestRoute);
app.use('/api/v1/query', queryRoute);
app.use('/api/v1/doctor-panel', doctorPanelRoutes);
app.use('/api/v1/speech-report', speechReportRoutes);
app.use('/api/v1/payment', paymentRoutes);
app.use('/api/v1/notification', notificationRoutes);

app.get('/', (req, res) => res.send('Soft hear  Started'))

app.use((req, res) => res.status(404).json({ success: 0, message: 'Route not found', data: null }));
app.use(errorHandler);

process.on('unhandledRejection', (err) => console.error('UnhandledRejection:', err));

server.listen(config.PORT, () => {
    console.log(`Server running at ${config.USE_HTTPS ? 'https' : 'http'}://localhost:${config.PORT}`);
});
