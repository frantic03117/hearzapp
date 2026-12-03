const Slot = require("../models/Slot");
const moment = require("moment-timezone");
const User = require("../models/User");
const Booking = require("../models/Booking");


exports.create_slot_old = async (req, res) => {
    try {
        const finduser = req.user; // already loaded by Auth (User or Admin account)
        if (!["Clinic", "Doctor", "Admin"].includes(finduser.role)) {
            return res
                .status(403)
                .json({ success: 0, message: "Only clinic or doctor can add slots" });
        }
        let clinic_id;

        if (req.user.role == "Admin") {
            clinic_id = req.body.clinic_id
        } else {
            clinic_id =
                finduser.role === "Clinic" ? finduser._id : finduser.clinic;
        }
        const isValidClinic = await User.findOne({ _id: clinic_id, role: "Clinic" });
        if (!isValidClinic) {
            return res
                .status(403)
                .json({ clinic_id, success: 0, message: "Invalid clinic id", data: isValidClinic, clinic_id });
        }


        let { date, duration, gap, dayname, doctor, start_time, end_time } =
            req.body;

        if (!doctor && finduser.role === "Doctor") {
            doctor = finduser._id;
        }

        if (!duration || !gap || !dayname || !start_time || !end_time) {
            return res.json({
                success: 0,
                message: "Duration, gap, dayname, start_time, and end_time are required",
                data: null,
            });
        }

        // ✅ Validate dayname
        const weekdays = [
            "Sunday",
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
            "Friday",
            "Saturday",
        ];
        if (!weekdays.includes(dayname)) {
            return res.json({
                success: 0,
                message: "Please enter a correct dayname (e.g., Monday).",
                data: null,
            });
        }

        // ✅ Handle date if provided
        let slotDate = null;
        let weekdayName = dayname;
        if (date) {
            const parsedDate = new Date(date);
            if (isNaN(parsedDate)) {
                return res.json({ success: 0, message: "Invalid date format." });
            }
            weekdayName = weekdays[parsedDate.getDay()];
            slotDate = moment
                .tz(date, "Asia/Kolkata")
                .startOf("day")
                .utc()
                .toDate();
        }

        const durationMins = parseInt(duration, 10);
        const gapMins = parseInt(gap, 10);
        const totalStep = durationMins + gapMins;

        // ✅ Normalize times into IST
        let start = moment
            .tz(start_time, ["HH:mm", moment.ISO_8601], "Asia/Kolkata")
            .clone();
        let end = moment
            .tz(end_time, ["HH:mm", moment.ISO_8601], "Asia/Kolkata")
            .clone();

        if (!start.isBefore(end)) {
            return res.status(400).json({
                success: 0,
                message: "start_time must be before end_time",
            });
        }

        const slotsToSave = [];

        while (start.clone().add(durationMins, "minutes").isSameOrBefore(end)) {
            const slotStart = start.clone();
            const slotEnd = slotStart.clone().add(durationMins, "minutes");

            slotsToSave.push({
                doctor,
                clinic: clinic_id,
                date: slotDate || null,
                weekdayName,
                start_time: slotStart.format("HH:mm"),
                end_time: slotEnd.format("HH:mm"),
                status: "available",
                createdAt: new Date(),
                updatedAt: new Date(),
            });

            // Move forward by duration + gap
            start = slotEnd.clone().add(gapMins, "minutes");
        }

        if (slotsToSave.length === 0) {
            return res.json({
                success: 0,
                message: "No valid slots generated.",
                data: null,
            });
        }

        // ✅ Remove existing overlapping slots for doctor + clinic + day/date
        const deleteFilter = {
            clinic: clinic_id,
            doctor,
            weekdayName,
            date: slotDate || null,
        };
        await Slot.deleteMany(deleteFilter);

        // ✅ Insert new slots
        const savedSlots = await Slot.insertMany(slotsToSave);

        return res.status(201).json({
            success: 1,
            message: "Slots created successfully.",
            total_slots: savedSlots.length,
            data: savedSlots,
        });
    } catch (err) {
        console.error("Error creating slots:", err);
        return res.status(500).json({ success: 0, message: err.message });
    }
};
exports.create_slot = async (req, res) => {
    try {
        const finduser = req.user; // already loaded by Auth (User or Admin account)
        if (!["Clinic", "Doctor", "Admin"].includes(finduser.role)) {
            return res
                .status(403)
                .json({ success: 0, message: "Only clinic, doctor or admin can add slots" });
        }

        let {
            date, duration, gap, dayname,
            start_time, end_time,
            applyAllDoctors = false, applyAllClinicAllDoctors = false,
            clinic_id
        } = req.body;

        // ✅ For Clinic users, override clinic_id
        if (finduser.role === "Clinic") {
            clinic_id = finduser._id;
        }
        // SECURITY: bulk modes wipe & regenerate other doctors' slots -> restrict who can use them
        if (applyAllClinicAllDoctors && finduser.role !== "Admin") {
            return res.status(403).json({ success: 0, message: "Only admin can apply slots to all clinics" });
        }
        if (applyAllDoctors && !["Admin", "Clinic"].includes(finduser.role)) {
            return res.status(403).json({ success: 0, message: "Only admin or clinic can apply slots to all doctors" });
        }
        if (finduser.role === "Doctor") {
            applyAllDoctors = false;
            applyAllClinicAllDoctors = false;
            if (!finduser.clinic) {
                return res.json({ success: 0, message: "Your profile is not linked to a clinic yet. Please contact the clinic/admin." });
            }
        }
        const durationCheck = parseInt(duration, 10), gapCheck = parseInt(gap, 10);
        if (!(durationCheck >= 5 && durationCheck <= 240) || !(gapCheck >= 0 && gapCheck <= 240)) {
            return res.json({ success: 0, message: "Duration must be 5-240 minutes and gap 0-240 minutes" });
        }

        // ✅ Validate required fields
        if (!duration || !gap || !dayname || !start_time || !end_time) {
            return res.json({
                success: 0,
                message: "Duration, gap, dayname, start_time, and end_time are required",
            });
        }

        // ✅ Normalize dayname to array
        const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
        const dayList = Array.isArray(dayname) ? dayname : [dayname];
        for (const day of dayList) {
            if (!weekdays.includes(day)) {
                return res.json({
                    success: 0,
                    message: `Invalid dayname: ${day}. Must be one of ${weekdays.join(", ")}`,
                });
            }
        }

        // ✅ Handle optional date
        let slotDate = null;
        if (date) {
            const parsedDate = new Date(date);
            if (isNaN(parsedDate)) {
                return res.json({ success: 0, message: "Invalid date format." });
            }
            slotDate = moment.tz(date, "Asia/Kolkata").startOf("day").utc().toDate();
        }

        const durationMins = parseInt(duration, 10);
        const gapMins = parseInt(gap, 10);

        let targetDoctors = [];

        // ✅ Mode 1: Apply to all doctors in one clinic
        if (applyAllDoctors) {
            if (!clinic_id) {
                return res.json({
                    success: 0,
                    message: "clinic_id is required when applyAllDoctors = true",
                });
            }
            targetDoctors = await User.find({ clinic: clinic_id, role: "Doctor" }, { _id: 1, clinic: 1 });
        }

        // ✅ Mode 2: Apply to all doctors of all clinics
        else if (applyAllClinicAllDoctors) {
            targetDoctors = await User.find({ role: "Doctor" }, { _id: 1, clinic: 1 });
        }

        // ✅ Mode 3: Apply for current doctor only
        else if (!applyAllDoctors && !applyAllClinicAllDoctors && finduser.role === "Doctor") {
            targetDoctors = [{ _id: finduser._id, clinic: finduser.clinic }];
        }

        else if (!applyAllDoctors && !applyAllClinicAllDoctors && finduser.role === "Clinic") {
            if (!req.body.doctor) {
                return res.json({ success: 0, message: "No doctor found" })
            }
            targetDoctors = await User.find({ clinic: finduser._id, role: "Doctor", _id: req.body.doctor }, { _id: 1, clinic: 1 });
        }

        else if (!applyAllDoctors && !applyAllClinicAllDoctors && finduser.role === "Admin") {
            if (!req.body.doctor) {
                return res.json({ success: 0, message: "No doctor found" })
            }
            targetDoctors = await User.find({ clinic: clinic_id, role: "Doctor", _id: req.body.doctor }, { _id: 1, clinic: 1 });
        }

        else {
            return res.json({
                success: 0,
                message: "Please enable applyAllDoctors or applyAllClinicAllDoctors, or be a Doctor.",
            });
        }

        if (targetDoctors.length == 0) {
            return res.json({
                success: 0,
                message: "Doctors not found",
            });
        }
        const allSlotsToSave = [];

        // ✅ Generate slots per doctor & per day
        for (const doc of targetDoctors) {
            for (const weekdayName of dayList) {
                let start = moment.tz(start_time, ["HH:mm", moment.ISO_8601], "Asia/Kolkata").clone();
                let end = moment.tz(end_time, ["HH:mm", moment.ISO_8601], "Asia/Kolkata").clone();

                if (!start.isBefore(end)) {
                    return res.status(400).json({
                        success: 0,
                        message: "start_time must be before end_time",
                    });
                }

                while (start.clone().add(durationMins, "minutes").isSameOrBefore(end)) {
                    const slotStart = start.clone();
                    const slotEnd = slotStart.clone().add(durationMins, "minutes");

                    allSlotsToSave.push({
                        doctor: doc._id,
                        clinic: doc.clinic || clinic_id,
                        date: slotDate || null,
                        weekdayName,
                        start_time: slotStart.format("HH:mm"),
                        end_time: slotEnd.format("HH:mm"),
                        status: "available",
                        createdAt: new Date(),
                        updatedAt: new Date(),
                    });

                    start = slotEnd.clone().add(gapMins, "minutes");
                }

                // ✅ Remove old slots for this doctor + clinic + day
                const deleteFilter = {
                    clinic: doc.clinic || clinic_id,
                    doctor: doc._id,
                    weekdayName,
                    date: slotDate || null,
                };
                await Slot.deleteMany(deleteFilter);
            }
        }

        if (allSlotsToSave.length === 0) {
            return res.json({
                success: 0,
                message: "No valid slots generated.",
            });
        }

        // ✅ Insert new slots
        const savedSlots = await Slot.insertMany(allSlotsToSave);

        return res.status(201).json({
            success: 1,
            message: `Slots created successfully for ${targetDoctors.length} doctor(s).`,
            total_slots: savedSlots.length,
            data: savedSlots,
        });

    } catch (err) {
        console.error("Error creating slots:", err);
        return res.status(500).json({ success: 0, message: err.message });
    }
};



exports.get_slot = async (req, res) => {
    try {
        const { dayname, date = new Date(), clinic, doctor, category } = req.query;
        const fdata = {
            isHoliday: false
        };
        if (req.user) {
            if (req.user.role == "Clinic") {
                fdata['clinic'] = req.user._id
            }
        }
        if (doctor) {
            fdata['doctor'] = String(doctor);
        }
        // a doctor only ever sees his own calendar
        if (req.user && req.user.role == "Doctor") {
            fdata['doctor'] = req.user._id;
        }

        const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
        // if (date) {
        //     fdata["date"] = moment.tz(date, "Asia/Kolkata").startOf("day").utc().toDate();

        // }
        if (clinic && !(req.user && req.user.role == "Clinic")) {
            fdata["clinic"] = String(clinic);
        }
        if (dayname) {
            fdata["weekdayName"] = dayname;
        }
        if (!date) {
            return res.json({ success: 0, message: "date not found" });
        }


        const parsedDate = new Date(date);
        if (isNaN(parsedDate)) {
            return res.json({ success: 0, data: null, message: "Invalid date format." });
        }
        const utdate = moment.tz(date, "Asia/Kolkata").startOf("day").utc().toDate();
        fdata['weekdayName'] = weekdays[parsedDate.getDay()];
        const findholiday = {
            date: utdate,
            isHoliday: true,
            doctor: fdata['doctor'],
            status: "blocked"
        }

        if (req.user && req.user.role == "Clinic") {
            findholiday['clinic'] = req.user._id;
        }
        if (req.user && req.user.role == "Doctor") {
            findholiday['doctor'] = req.user._id;
        }
        if (clinic && !(req.user && req.user.role == "Clinic")) {
            findholiday['clinic'] = String(clinic)
        }

        const isholiday = await Slot.findOne(findholiday);

        if (isholiday) {
            return res.json({ isholiday, data: [], success: 0, message: "Given date is marked as holiday" })
        }
        const findisblocked = {
            date: utdate,
            status: "blocked"
        }
        if (req.user && req.user.role == "Clinic") {
            findisblocked['clinic'] = req.user._id;
        }
        if (req.user && req.user.role == "Doctor") {
            findisblocked['doctor'] = req.user._id;
        }
        if (clinic && !(req.user && req.user.role == "Clinic")) {
            findisblocked['clinic'] = String(clinic)
        }
        if (fdata['doctor']) {
            findisblocked['doctor'] = fdata['doctor'];
        }
        const blockedSlots = await Slot.find(findisblocked);
        const slots = await Slot.find({ ...fdata, status: "available" }).populate([{
            path: 'clinic',
            select: 'name email mobile profile_image role'
        }, {
            path: 'doctor',
            select: 'name email mobile profile_image role'
        }]).lean().sort({ start_time: 1 });
        // return res.json({ slots });
        const today = moment(date).tz('Asia/Kolkata').format('YYYY-MM-DD');

        const formattedSlots = await Promise.all(slots.map(async slot => {
            const startTime = moment.tz(`${today} ${slot.start_time}`, 'YYYY-MM-DD HH:mm', 'Asia/Kolkata')
                .format('YYYY-MM-DD HH:mm');
            const endTime = moment.tz(`${today} ${slot.end_time}`, 'YYYY-MM-DD HH:mm', 'Asia/Kolkata')
                .format('YYYY-MM-DD HH:mm');
            const blockedSlot = blockedSlots.find(
                b => b.start_time === slot.start_time && b.end_time === slot.end_time
            );

            return {
                ...slot,
                date,
                start_time: startTime,
                end_time: endTime,
                status: blockedSlot ? 'blocked' : slot.status || 'available',
                // only staff/doctor may see who booked a slot
                booking: blockedSlot && req.user && req.user.role !== "User"
                    ? await Booking.findOne({ booked_slot: blockedSlot._id }).populate('user', 'name mobile gender dob custom_request_id').lean()
                    : null,
                blocked_id: blockedSlot ? blockedSlot._id : null
            };
        }));
        return res.json({
            success: 1,
            message: "Available slots fetched successfully",
            data: formattedSlots
        });

    } catch (error) {
        console.error(error);
        return res.status(500).json({ success: 0, message: "Server error" });
    }
};
exports.mark_holiday = async (req, res) => {
    try {
        // const clinic_id = req.user._id;
        // const findclinic = await User.findOne({ _id: clinic_id, role: "Clinic" });
        // if (!findclinic) {
        //     return res.json({ success: 0, message: "Only clinic can add slots", data: null })
        // }
        let { date, clinic, doctor } = req.body;
        if (!date) {
            return res.json({ success: 0, message: "date is required", data: null })
        }
        if (req.user.role === "Doctor") {
            doctor = req.user._id;
            clinic = req.user.clinic;
        } else if (req.user.role === "Clinic") {
            clinic = req.user._id;
            const own = await User.exists({ _id: doctor, clinic: req.user._id, role: "Doctor" });
            if (!own) return res.status(403).json({ success: 0, message: "Doctor does not belong to your clinic", data: null });
        } else if (!["Admin", "SubAdmin"].includes(req.user.role)) {
            return res.status(403).json({ success: 0, message: "Not allowed", data: null });
        }
        const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
        const parsedDate = new Date(date);
        const weekdayname = weekdays[parsedDate.getDay()];

        const blockdata = {
            weekdayName: weekdayname,
            clinic: clinic,
            doctor: doctor,
            status: "blocked",
            isHoliday: true,
            date: moment.tz(date, "Asia/Kolkata").startOf("day").utc().toDate(),
            createdAt: new Date()
        }
        const isAlreadyBlocked = await Slot.findOne({
            clinic: clinic,
            doctor: doctor,
            status: "blocked",
            isHoliday: true,
            date: moment.tz(date, "Asia/Kolkata").startOf("day").utc().toDate(),
        });
        let resp;
        if (isAlreadyBlocked) {
            resp = await Slot.findOneAndUpdate({ _id: isAlreadyBlocked._id }, { $set: blockdata });
        } else {
            resp = await Slot.create(blockdata);
        }

        return res.json({ success: 1, message: "holiday added successfully", data: resp });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null })
    }
}
exports.block_slot = async (req, res) => {
    try {
        const finduser = req.user; // already loaded by Auth (User or Admin account)
        if (!['Clinic', 'Doctor'].includes(finduser.role)) {
            return res.status(403).json({ success: 0, message: "Only clinic can add slots", data: null })
        }
        const clinic_id = finduser.role == "Clinic" ? finduser._id : finduser.clinic;

        const { slot, date } = req.body;
        if (!date) {
            return res.json({ success: 0, message: "date is required", data: null })
        }
        const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
        const parsedDate = new Date(date);
        const weekdayname = weekdays[parsedDate.getDay()];
        const slotQuery = { _id: slot, clinic: clinic_id, weekdayName: weekdayname };
        if (finduser.role === "Doctor") slotQuery.doctor = finduser._id;
        const findSlot = await Slot.findOne(slotQuery);
        if (!findSlot) {
            return res.json({ success: 0, message: "No slot found" });
        }
        const blockdata = {
            weekdayName: weekdayname,
            status: "blocked",
            doctor: findSlot.doctor,
            "clinic": findSlot.clinic,
            date: moment.tz(date, "Asia/Kolkata").startOf("day").utc().toDate(),
            start_time: findSlot.start_time,
            end_time: findSlot.end_time,
            createdAt: new Date()
        }
        const findalreadyblocked = await Slot.findOne({
            weekdayName: weekdayname,
            status: "blocked",
            doctor: findSlot.doctor,
            "clinic": findSlot.clinic,
            date: moment.tz(date, "Asia/Kolkata").startOf("day").utc().toDate(),
            start_time: findSlot.start_time,
            end_time: findSlot.end_time,
        });
        let resp;
        if (findalreadyblocked) {
            resp = await Slot.findOneAndUpdate({ _id: findalreadyblocked._id }, { $set: blockdata }, { new: true });
        } else {
            resp = await Slot.create(blockdata);
        }
        return res.json({ success: 1, message: "Slot blocked successfully", data: resp });

    } catch (err) {
        return res.json({ success: 0, message: err.message })
    }
}
exports.unblock_slot = async (req, res) => {
    try {
        const { blocked_id } = req.body;
        const own = { _id: blocked_id, status: "blocked" };
        if (req.user.role === "Doctor") own.doctor = req.user._id;
        else if (req.user.role === "Clinic") own.clinic = req.user._id;
        else if (!["Admin", "SubAdmin"].includes(req.user.role)) {
            return res.status(403).json({ success: 0, message: "Not allowed" });
        }
        const blocked = await Slot.findOne(own);
        if (!blocked) {
            return res.status(404).json({ success: 0, message: "Blocked slot not found" });
        }
        const findBooking = await Booking.findOne({ booked_slot: blocked_id, status: { $ne: "Cancelled" } });
        if (findBooking) {
            return res.status(409).json({ success: 0, message: "A booking exists for this slot. Cancel or reschedule it first." })
        }
        const resp = await Slot.deleteOne({ _id: blocked_id });
        return res.json({ success: 1, message: "Deleted successfully" })
    } catch (err) {
        return res.json({ success: 0, message: err.message })
    }
}
