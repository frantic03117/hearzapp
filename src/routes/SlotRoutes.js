const { Router } = require("express");
const { Auth, OptionalAuth, allowRoles } = require("../middleware/Auth");
const staff = allowRoles('Admin', 'SubAdmin', 'Clinic', 'Doctor');
const { create_slot, get_slot, mark_holiday, block_slot, unblock_slot } = require("../controllers/SlotController");

const router = Router();
router.post('/', Auth, staff, create_slot);
router.post('/holiday', Auth, staff, mark_holiday);
router.post('/block', Auth, staff, block_slot);
router.post('/un-block', Auth, staff, unblock_slot);
router.get('/', Auth, get_slot);
router.get('/find', get_slot);

module.exports = router;