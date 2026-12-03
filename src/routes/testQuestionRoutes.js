const express = require('express');
const router = express.Router();
const controller = require('../controllers/testQuestionController');
const { Auth, allowRoles } = require('../middleware/Auth');
const admin = allowRoles('Admin', 'SubAdmin');

router.post('/', Auth, admin, controller.createTestQuestion);
router.get('/', controller.getAllTestQuestions);
router.get('/filter', controller.product_suggestion_filter_question);
router.get('/show/:id', controller.getTestQuestionById);
router.put('/update/:id', Auth, admin, controller.updateTestQuestion);
router.delete('/delete/:id', Auth, admin, controller.deleteTestQuestion);

module.exports = router;
