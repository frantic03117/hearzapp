const Booking = require("../models/Booking");
const Slot = require("../models/Slot");
const moment = require("moment-timezone");
const User = require("../models/User");
const Razorpay = require("razorpay");
const mongoose = require('mongoose');
// const ObjectId = mongoose.Types.ObjectId;
require('dotenv').config();
const { createAppointment, rescheduleAppointment, rescheduleBlocker, USER_RESCHEDULE_HOURS, CLOSED } = require("../services/appointments");
const keyid = process.env.TEST_KEY_ID;
const secretid = process.env.TEST_SECRET_KEY;
const razorpay_instance = new Razorpay({
    key_id: keyid,
    key_secret: secretid
});

/**
 * POST /booking  (app user). Books a doctor's slot at a clinic, online or in clinic.
 * The time is blocked on the doctor's whole timeline (every clinic and mode).
 */
exports.create_booking = async (req, res) => {
    try {
        if (req.user.role !== "User") {
            return res.status(403).json({ success: 0, message: "Use the doctor or admin panel to create appointments for patients" });
        }
        const { clinic_id, doctor_id, slot_id, booking_date, service } = req.body;
        if (!service) return res.json({ success: 0, message: "Service is required", data: [] });
        if (![clinic_id, doctor_id, slot_id].every(v => mongoose.Types.ObjectId.isValid(v))) {
            return res.status(400).json({ success: 0, message: "Invalid clinic, doctor or slot", data: [] });
        }
        const out = await createAppointment(req.user, req.body, { paid: true });
        if (out.error) return res.status(out.status || 400).json({ success: 0, message: out.error, data: [] });
        return res.json({ success: 1, message: "Booking successful", data: out.booking });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: [] });
    }
};
/** POST /booking/manual (staff) — appointment without payment, with a slot or a custom time. */
exports.create_manual_booking = async (req, res) => {
    try {
        const out = await createAppointment(req.user, req.body, { paid: false });
        if (out.error) return res.status(out.status || 400).json({ success: 0, message: out.error, data: null });
        const data = await Booking.findById(out.booking._id).populate([
            { path: "user", select: "custom_request_id name mobile" }, { path: "doctor", select: "name" }, { path: "clinic", select: "name" },
            { path: "service", select: "title slug type media_value file short_description" },
        ]).lean();
        return res.json({ success: 1, message: "Appointment created", data });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
};
exports.get_booking = async (req, res) => {
    try {
        // await Booking.deleteMany({});
        const userId = req.user._id;
        const role = req.user.role;
        const { id, filters, date } = req.query;
        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const perPage = Math.min(Math.max(parseInt(req.query.perPage, 10) || 10, 1), 100);
        let fdata = {}
        if (id) {
            if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ success: 0, message: "Invalid id", data: [] });
            fdata['_id'] = id;
        }
        if (date) {
            fdata["booking_date"] = moment.tz(date, "Asia/Kolkata").startOf("day").utc().toDate();
        }
        if (filters) {
            // SECURITY: only allow plain equality filters on known fields (no $where / operators)
            let parsed = {};
            try { parsed = JSON.parse(filters); } catch (_) { parsed = {}; }
            const ALLOWED = ['status', 'payment_status', 'mode', 'user', 'doctor', 'clinic', 'service', 'manual_booking_id', 'bill_no', 'is_rescheduled', 'created_by_role'];
            const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 100);
            for (const k of ALLOWED) {
                const v = parsed?.[k];
                if (v === undefined || v === null || v === '') continue;
                if (typeof v !== 'object') fdata[k] = String(v);
                // admin panel sends { $regex, $options } -> rebuild a safe, escaped, case-insensitive regex
                else if (typeof v.$regex === 'string') fdata[k] = { $regex: esc(v.$regex), $options: 'i' };
            }
            for (const k of ['start_at', 'booking_date', 'createdAt']) {
                const v = parsed?.[k];
                if (v && typeof v === 'object') {
                    const range = {};
                    if (v.$gte && !isNaN(new Date(v.$gte))) range.$gte = new Date(v.$gte);
                    if (v.$lte && !isNaN(new Date(v.$lte))) range.$lte = new Date(v.$lte);
                    if (Object.keys(range).length) fdata[k] = range;
                }
            }
        }
        // Row-level access: these always win over any filter supplied by the client
        if (role == "User") {
            fdata['user'] = userId
        }
        if (role == "Clinic") {
            fdata['clinic'] = userId
        }
        if (role == "Doctor") {
            fdata['doctor'] = userId
        }
        const totalDocs = await Booking.countDocuments(fdata);
        const totalPages = Math.ceil(totalDocs / perPage);
        const skip = (page - 1) * perPage;
        let bookings = await Booking.find(fdata).populate([{
            path: 'clinic',
            select: 'custom_request_id name mobile  address role profile_image'
        },
        {
            path: "user",
            select: 'custom_request_id name mobile gender dob address role profile_image'
        },
        {
            path: "doctor",
            select: 'custom_request_id name mobile gender dob address role profile_image'
        },
        { path: "reschedule_history.by", select: "name role" },
        { path: "reschedule_history.from_clinic", select: "name" },
        { path: "reschedule_history.to_clinic", select: "name" },
        // the booked service (a Setting, e.g. "Hearing test", "ENT consultation")
        { path: "service", select: "title slug type media_value file short_description" },
        ]).sort({ booking_date: -1 }).skip(skip).limit(perPage).lean();
        bookings = bookings.map(booking => ({
            ...booking,
            start_at: moment.utc(booking.start_at).tz("Asia/Kolkata").format("YYYY-MM-DD HH:mm:ss"),
            end_at: moment.utc(booking.end_at).tz("Asia/Kolkata").format("YYYY-MM-DD HH:mm:ss"),
            booking_date: moment.utc(booking.booking_date).tz("Asia/Kolkata").format("YYYY-MM-DD"),
            can_reschedule: !rescheduleBlocker(req.user, booking),
            reschedule_until: role === "User" && booking.start_at
                ? moment.utc(booking.start_at).subtract(USER_RESCHEDULE_HOURS, "hours").tz("Asia/Kolkata").format("YYYY-MM-DD HH:mm:ss")
                : null,
        }));
        const pagination = { perPage, page, totalPages, totalDocs };
        return res.json({ success: 1, message: "List of bookings", data: bookings, pagination });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: [] })
    }
}
exports.cancel_booking = async (req, res) => {
    try {
        const { booking_id } = req.body;
        if (!mongoose.Types.ObjectId.isValid(booking_id)) return res.status(400).json({ success: 0, message: "Invalid booking id" });
        const fdata = { _id: booking_id };
        if (req.user.role == "User") fdata['user'] = req.user._id;
        if (req.user.role == "Doctor") fdata['doctor'] = req.user._id;
        if (req.user.role == "Clinic") fdata['clinic'] = req.user._id;
        const bookingdata = await Booking.findOne(fdata);
        if (!bookingdata) return res.json({ success: 0, message: "Invalid booking id" });
        if (CLOSED.includes(bookingdata.status)) return res.json({ success: 0, message: `Appointment is already ${bookingdata.status}` });
        if (bookingdata.booked_slot) await Slot.deleteOne({ _id: bookingdata.booked_slot });
        await Booking.updateOne({ _id: booking_id }, { $set: { status: "Cancelled", booked_slot: null } });
        return res.json({ success: 1, message: "Booking cancelled", data: [] });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error" });
    }
}
/**
 * PUT /booking/update  body { booking_id, booking_date, slot_id | start_time+end_time, clinic_id?, mode?, reason? }
 * Patients may reschedule only until 24 hours before the appointment. Every move is recorded.
 */
exports.update_booking = async (req, res) => {
    try {
        const { booking_id } = req.body;
        if (!mongoose.Types.ObjectId.isValid(booking_id)) {
            return res.status(400).json({ success: 0, message: "Invalid booking id" });
        }
        const fdata = { _id: booking_id };
        if (req.user.role == "User") fdata['user'] = req.user._id;
        else if (req.user.role == "Doctor") fdata['doctor'] = req.user._id;
        else if (req.user.role == "Clinic") fdata['clinic'] = req.user._id;
        else if (!["Admin", "SubAdmin"].includes(req.user.role)) return res.status(403).json({ success: 0, message: "Not allowed" });
        const findbooking = await Booking.findOne(fdata);
        if (!findbooking) return res.status(404).json({ success: 0, message: "Invalid booking id" });

        const out = await rescheduleAppointment(req.user, findbooking, req.body);
        if (out.error) return res.status(out.status || 400).json({ success: 0, message: out.error, data: [] });
        const data = await Booking.findById(out.booking._id).populate(['booked_slot', { path: "service", select: "title slug type media_value file short_description" }]).lean();
        return res.json({ success: 1, message: "Appointment rescheduled", data });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error" });
    }
}
exports.update_payment_status = async (req, res) => {
    try {
        const { orderId } = req.params;
        const order = await razorpay_instance.orders.fetch(orderId);
        if (!order) {
            return res.json({ success: 0, message: "Not found" });
        }
        const pstatu = ['paid', 'Paid', 'success', 'Success'].includes(order.status) ? 'Success' : "Failed";
        const data = { payment_status: pstatu, payment_gateway_response: order, status: order.status == "paid" ? 'booked' : "pending" };
        const bookingdata = await Booking.findOneAndUpdate({ gateway_order_id: orderId }, { $set: data }, { new: true });
        if (order.status != "paid") {
            const booked_slot = bookingdata.booked_slot;
            await Slot.deleteOne({ _id: booked_slot });
        }
        return res.json({ success: 1, message: `Your payment was ${order.status}`, data: bookingdata })
    } catch (err) {
        return res.json({ success: 0, message: err.message });
    }
}
exports.mark_booking_completed = async (req, res) => {
    try {
        const { booking_id } = req.body;
        const bdata = {
            "status": "Completed",
            "is_completed": "Completed"
        }
        const new_booking = await Booking.findOneAndUpdate({ _id: booking_id }, { $set: bdata }, { new: true });
        return res.json({ success: 1, message: "Booking updated successfully", data: new_booking })
    } catch (error) {
        return res.json({ success: 0, message: error.message })
    }
}


