const { Router } = require("express");
const { get_category, create_category, delete_category, update_category, get_perscription, write_perscription, delete_perscription, update_perscription } = require("../controllers/PrescriptionController");
const { Auth, allowRoles } = require("../middleware/Auth");
const admin = allowRoles('Admin', 'SubAdmin');

const router = Router();
router.get('/category', Auth, get_category);
router.post('/category', Auth, admin, create_category);
router.delete('/category/delete/:id', Auth, admin, delete_category);
router.put('/category/update/:id', Auth, admin, update_category);
router.get('/', Auth, get_perscription);
router.post('/', Auth, allowRoles('Doctor', 'Admin'), write_perscription);
router.delete('/delete/:id', Auth, allowRoles('Doctor', 'Admin'), delete_perscription);
router.put('/update/:id', Auth, allowRoles('Doctor', 'Admin'), update_perscription);
module.exports = router;