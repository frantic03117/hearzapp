const { Router } = require("express");
const { Auth, allowRoles } = require("../middleware/Auth");
const { rateLimit } = require("../middleware/Security");
const { get_clinics, store_profile, clinic_login, clinic_verified } = require("../controllers/ClinicController");
const store = require("../middleware/Upload");

const router = Router();
router.get('/', Auth, get_clinics);
router.get('/all', get_clinics);
router.post('/register', Auth, allowRoles('Admin', 'SubAdmin'), store.fields([
    { name: 'profile_image', maxCount: 1 },
    { name: 'registration_certificate', maxCount: 1 },
    { name: 'graduation_certificate', maxCount: 1 },
    { name: 'post_graduation_certificate', maxCount: 1 },
    { name: 'mci_certificate', maxCount: 1 },
    { name: 'aadhaar_front', maxCount: 1 },
    { name: 'aadhaar_back', maxCount: 1 },
    { name: 'pan_image', maxCount: 1 }
]), store_profile);
router.post('/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 10 }), clinic_login);
router.get('/verify/:id', Auth, allowRoles('Admin', 'SubAdmin'), clinic_verified);
module.exports = router;