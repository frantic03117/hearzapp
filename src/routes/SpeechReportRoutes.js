const { Router } = require("express");
const { Auth, allowRoles } = require("../middleware/Auth");
const { rateLimit } = require("../middleware/Security");
const store = require("../middleware/Upload");
const c = require("../controllers/SpeechReportController");

const staff = allowRoles("Admin", "SubAdmin", "Employee");
const writer = allowRoles("Admin", "SubAdmin");
const router = Router();

// opened by the phone's browser: the key in the link is the permission
router.get("/pdf/:key", c.pdfByKey);

// app
router.get("/mine", Auth, c.mine);
router.post("/from-session", Auth, c.fromSession);
router.post("/upload", rateLimit({ windowMs: 60 * 60 * 1000, max: 30 }), Auth, store.single("file"), c.upload);

// admin panel
router.get("/", Auth, staff, c.list);
router.post("/", Auth, writer, c.create);
router.get("/export", Auth, staff, c.exportXlsx);
router.get("/next-session", Auth, staff, c.next);

// the controller checks who may open, change or delete a report
router.get("/:id", Auth, c.detail);
router.get("/:id/pdf", Auth, c.pdf);
router.get("/:id/pdf-link", Auth, c.pdfLink);
router.put("/:id", Auth, allowRoles("Admin", "SubAdmin", "Doctor"), c.update);
router.delete("/:id", Auth, c.remove);

module.exports = router;
