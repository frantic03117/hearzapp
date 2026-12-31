const { Router } = require("express");
const { create_booking, create_manual_booking, cancel_booking, get_booking, update_payment_status, update_booking } = require("../controllers/BookingController");
const { Auth, allowRoles } = require("../middleware/Auth");

const router = Router();
router.post('/', Auth, create_booking);
router.post('/manual', Auth, allowRoles('Admin', 'SubAdmin', 'Clinic', 'Doctor'), create_manual_booking);
router.put('/update', Auth, update_booking);
router.put('/cancel', Auth, cancel_booking);
router.get('/', Auth, get_booking);
router.get('/update-payment-status/:orderId', Auth, update_payment_status);
module.exports = router;