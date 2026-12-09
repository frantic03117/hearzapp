const { Router } = require("express");
const { Auth, allowRoles } = require("../middleware/Auth");
const store = require("../middleware/Upload");
const { rateLimit } = require("../middleware/Security");
const c = require("../controllers/DoctorPanelController");

// ENT Doctor panel  ->  /api/v1/doctor-panel
const router = Router();
router.use(Auth, allowRoles("Doctor"));

router.get("/dashboard", c.dashboard);

router.get("/clinics", c.clinics);
router.get("/patient-lookup", rateLimit({ windowMs: 60 * 1000, max: 30 }), c.patientLookup);

router.get("/appointments", c.appointments);
router.post("/appointments", c.createAppointment);
router.get("/appointments/export", c.exportAppointments);
router.get("/appointments/:id", c.appointment);
router.put("/appointments/:id/status", c.updateAppointmentStatus);
router.put("/appointments/:id/reschedule", c.rescheduleAppointment);

router.get("/patients", c.patients);
router.get("/patients/export", c.exportPatients);
router.get("/patients/:id", c.patient);

router.get("/hearing-tests", c.hearingTests);
router.get("/hearing-tests/export", c.exportHearingTests);
router.get("/hearing-tests/:id", c.hearingTest);

router.get("/prescriptions/categories", c.prescriptionCategories);
router.get("/prescriptions", c.prescriptions);
router.post("/prescriptions", c.createPrescription);
router.put("/prescriptions/:id", c.updatePrescription);
router.delete("/prescriptions/:id", c.deletePrescription);

router.get("/profile", c.profile);
router.put("/profile", store.single("profile_image"), c.updateProfile);
router.put("/change-password", rateLimit({ windowMs: 15 * 60 * 1000, max: 5 }), c.changePassword);

module.exports = router;
