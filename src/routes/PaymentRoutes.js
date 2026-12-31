const { Router } = require("express");
const { Auth, allowRoles } = require("../middleware/Auth");
const { rateLimit } = require("../middleware/Security");
const c = require("../controllers/PaymentController");

const staff = allowRoles("Admin", "SubAdmin", "Employee");
const router = Router();

// called by Razorpay: the signature is the permission
router.post("/webhook", c.webhook);

// checkout page in the browser: the key in the address is the permission
router.get("/checkout/:key", c.checkoutPage);
router.post("/checkout/:key", c.checkoutDone);

router.post("/order", rateLimit({ windowMs: 10 * 60 * 1000, max: 300 }), Auth, c.order);
router.get("/status/:bookingId", Auth, c.status);
router.get("/export", Auth, staff, c.exportXlsx);
router.get("/", Auth, c.list);

module.exports = router;
