const { Router } = require("express");
const { Auth, allowRoles } = require("../middleware/Auth");
const { createOrUpdateAttempt, getAttempts, deleteAttempt } = require("../controllers/TestAttemptController");
const responses = require("../controllers/QuestionnaireResponseController");

const staff = allowRoles("Admin", "SubAdmin", "Employee");
const router = Router();
router.post('/', Auth, createOrUpdateAttempt);
router.get('/', Auth, getAttempts);

// app profile: questionnaires of the logged-in user (taken by or for them)
router.get('/my-responses', Auth, responses.mine);
router.get('/my-responses/:id', Auth, responses.myDetail);

// admin panel: all questionnaire responses grouped by test session
router.get('/responses', Auth, staff, responses.list);
router.get('/responses/tests', Auth, staff, responses.tests);
router.get('/responses/export', Auth, staff, responses.exportXlsx);
router.get('/responses/:id', Auth, staff, responses.detail);

router.delete('/:id', Auth, deleteAttempt);

module.exports = router;
