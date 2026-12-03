const { Router } = require("express");
const { get_setting, create_setting, delete_setting, update_setting, update_activation, getTypes } = require("../controllers/SettingController");
const store = require("../middleware/Upload");
const { Auth, allowRoles } = require("../middleware/Auth");

// Settings drive the whole app (categories, states, filters…) -> only the Admin role may change them
const admin = allowRoles('Admin');

const router = Router();
router.get('/', get_setting);
router.get('/setting-type', Auth, admin, getTypes);
router.post('/', Auth, admin, store.single('file'), create_setting);
router.delete('/delete/:id', Auth, admin, delete_setting);
router.put('/update/:id', Auth, admin, store.single('file'), update_setting);
router.put('/activation/:id', Auth, admin, update_activation);
module.exports = router;
