const { Router } = require("express");
const { getKeys, getForms, createKey, deleteKey, updateKey } = require("../controllers/VariantKeyController");
const { Auth, allowRoles } = require("../middleware/Auth");

const admin = allowRoles('Admin', 'SubAdmin');

const router = Router();
router.get('/', getKeys);
router.get('/forms', getForms);
router.post('/', Auth, admin, createKey);
router.delete('/delete/:id', Auth, admin, deleteKey);
router.put('/update/:id', Auth, admin, updateKey);
module.exports = router;
