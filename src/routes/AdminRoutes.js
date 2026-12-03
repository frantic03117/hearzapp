const { Router } = require("express");
const { Auth, allowRoles } = require("../middleware/Auth");
const { dashboard } = require("../controllers/AdminController");

const router = Router();
router.get('/dashboard', Auth, allowRoles('Admin', 'SubAdmin', 'Employee'), dashboard);
module.exports = router;