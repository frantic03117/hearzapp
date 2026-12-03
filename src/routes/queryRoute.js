const { Router } = require("express");
const { getQueries, createQuery } = require("../controllers/QueryController");
const { Auth, allowRoles } = require("../middleware/Auth");
const { rateLimit } = require("../middleware/Security");

const router = new Router();
// SECURITY: customer enquiries are private -> staff only
router.get('/', Auth, allowRoles('Admin', 'SubAdmin', 'Employee'), getQueries);
router.post('/', rateLimit({ windowMs: 60 * 60 * 1000, max: 20 }), createQuery);
module.exports = router;
