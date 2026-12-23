const { Router } = require("express");
const { allQuestions, createQuestion, updateQuestion, deleteQuestion, save_attempt, get_attempts } = require("../controllers/SuggestionQuestionController");
const { Auth, allowRoles } = require("../middleware/Auth");
const staff = allowRoles("Admin", "SubAdmin", "Employee");

const router = Router();
router.get('/', allQuestions);
router.post('/', Auth, staff, createQuestion);
router.post('/attempt', Auth, save_attempt);
router.get('/attempt', Auth, get_attempts);
router.put('/update/:id', Auth, staff, updateQuestion);
router.delete('/delete/:id', Auth, staff, deleteQuestion);
module.exports = router;