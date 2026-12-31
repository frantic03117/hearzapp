const { Router } = require("express");
const { Auth, OptionalAuth, allowRoles } = require("../middleware/Auth");
const staff = allowRoles('Admin', 'SubAdmin', 'Clinic', 'Doctor');
const { create_slot, get_slot, next_free, mark_holiday, block_slot, unblock_slot, get_schedule, delete_schedule } = require("../controllers/SlotController");

const router = Router();
router.post('/', Auth, staff, create_slot);
router.get('/schedule', Auth, staff, get_schedule);
router.delete('/schedule', Auth, staff, delete_schedule);
router.post('/holiday', Auth, staff, mark_holiday);
router.post('/block', Auth, staff, block_slot);
router.post('/un-block', Auth, staff, unblock_slot);
router.get('/', Auth, get_slot);
router.get('/find', OptionalAuth, get_slot);
router.get('/next', next_free);

module.exports = router;
