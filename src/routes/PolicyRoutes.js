const { Router } = require("express");
const { get_policies, _create, delete_policy } = require("../controllers/PolicyController");
const { Auth, allowRoles } = require("../middleware/Auth");

const admin = allowRoles('Admin', 'SubAdmin');

const router = Router();
router.get('/', get_policies);
router.post('/', Auth, admin, _create);
router.delete('/delete/:id', Auth, admin, delete_policy);
module.exports = router;
