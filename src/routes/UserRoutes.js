const { Router } = require("express");
const { verify_otp, update_profile, user_list, send_otp, store_profile, admin_login, my_profile, delete_user, listPrescription, uploadPrescription, deletePrescription } = require("../controllers/UserController");
const store = require("../middleware/Upload");
const { Auth, OptionalAuth, allowRoles } = require("../middleware/Auth");
const { rateLimit } = require("../middleware/Security");
const otpLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 5, message: 'Too many OTP requests. Try again in 10 minutes.' });
const verifyLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 10, message: 'Too many attempts. Try again in 10 minutes.' });
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: 'Too many login attempts. Try again in 15 minutes.' });
const signupLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 20 });
const UploadFile = require("../middleware/UploadFile");
const { save_group_question_answer, fetch_group_question_answer, get_test_report, start_test, save_filter_selection, get_my_test_session } = require("../controllers/TestAttemptController");
const { user_sessions } = require("../controllers/testQuestionController");

const router = Router();
router.post('/send-otp', otpLimiter, send_otp);
router.post('/verify-otp', verifyLimiter, verify_otp);
router.put('/update', Auth, store.fields([
    { name: 'profile_image', maxCount: 1 },
    { name: 'registration_certificate', maxCount: 1 },
    { name: 'graduation_certificate', maxCount: 1 },
    { name: 'post_graduation_certificate', maxCount: 1 },
    { name: 'mci_certificate', maxCount: 1 },
    { name: 'aadhaar_front', maxCount: 1 },
    { name: 'aadhaar_back', maxCount: 1 },
    { name: 'pan_image', maxCount: 1 }
]), update_profile);

router.put('/update/:id', Auth, store.fields([
    { name: 'profile_image', maxCount: 1 },
    { name: 'registration_certificate', maxCount: 1 },
    { name: 'graduation_certificate', maxCount: 1 },
    { name: 'post_graduation_certificate', maxCount: 1 },
    { name: 'mci_certificate', maxCount: 1 },
    { name: 'aadhaar_front', maxCount: 1 },
    { name: 'aadhaar_back', maxCount: 1 },
    { name: 'pan_image', maxCount: 1 }
]), update_profile);

router.post('/create', signupLimiter, OptionalAuth, store.fields([
    { name: 'profile_image', maxCount: 1 },
    { name: 'registration_certificate', maxCount: 1 },
    { name: 'graduation_certificate', maxCount: 1 },
    { name: 'post_graduation_certificate', maxCount: 1 },
    { name: 'mci_certificate', maxCount: 1 },
    { name: 'aadhaar_front', maxCount: 1 },
    { name: 'aadhaar_back', maxCount: 1 },
    { name: 'pan_image', maxCount: 1 }
]), store_profile);

router.post('/register', Auth, allowRoles('Admin', 'SubAdmin', 'Clinic'), store.fields([
    { name: 'profile_image', maxCount: 1 },
    { name: 'registration_certificate', maxCount: 1 },
    { name: 'graduation_certificate', maxCount: 1 },
    { name: 'post_graduation_certificate', maxCount: 1 },
    { name: 'mci_certificate', maxCount: 1 },
    { name: 'aadhaar_front', maxCount: 1 },
    { name: 'aadhaar_back', maxCount: 1 },
    { name: 'pan_image', maxCount: 1 }
]), store_profile);

// SECURITY: was public and returned every user (incl. passwords / Aadhaar / PAN)
router.get('/all', user_list);
router.get('/start-test', Auth, start_test);
router.get('/get-test-session', Auth, get_my_test_session);
router.post('/auth', loginLimiter, admin_login);
router.get('/', Auth, my_profile);
router.delete('/delete/:id', Auth, delete_user);
router.get('/hearing-medical-report', Auth, listPrescription);
router.post('/hearing-medical-report', Auth, UploadFile('pdf').single('file'), uploadPrescription);
router.post('/group-difficulty', Auth, save_group_question_answer);
router.get('/group-difficulty', Auth, fetch_group_question_answer);
router.delete('/deletePrescription/:id', Auth, deletePrescription);
router.get('/ear-medical-report', Auth, get_test_report);
router.post('/filter-selection', Auth, save_filter_selection);
router.get('/sessions', Auth, user_sessions);


module.exports = router;