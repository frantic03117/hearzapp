const { Router } = require("express");
const { Auth, allowRoles } = require("../middleware/Auth");
const { rateLimit } = require("../middleware/Security");
const c = require("../controllers/NotificationController");

const staff = allowRoles("Admin", "SubAdmin", "Employee");
const sender = allowRoles("Admin", "SubAdmin");
const router = Router();

// own notifications: app users, therapists (also under /doctor-panel/notifications) and admins
router.get("/", Auth, c.list);
router.get("/unread", Auth, c.unread);
router.put("/read", Auth, c.read);

// written by an admin
router.get("/sent", Auth, staff, c.sent);
router.get("/audience", Auth, sender, c.audience);
router.post("/send", rateLimit({ windowMs: 10 * 60 * 1000, max: 60 }), Auth, sender, c.send);

module.exports = router;
