const { default: mongoose } = require("mongoose");
const DoctorSpecialization = require("../models/DoctorSpecialization");
const User = require("../models/User");
const Specialization = require("../models/Specialization");

// a doctor belongs to a clinic through `clinic` (primary) or the `clinics` list
const inClinic = (f, id) => { f.$and = [...(f.$and || []), { $or: [{ clinic: id }, { clinics: id }] }]; };

exports.handle_specility = async (req, res) => {
    const { doctor_id } = req.params;
    if (!['Admin', 'Clinic'].includes(req.user.role) && req.user._id.toString() !== String(doctor_id)) {
        return res.status(403).json({ success: 0, message: "Not allowed", data: [] });
    }
    const isDoctorExists = await User.findOne({ role: 'Doctor', _id: doctor_id });
    if (!isDoctorExists) {
        return res.json({ success: 0, message: "Invalid therapiest", data: [] });
    }
    const { spcility_id } = req.body;
    const isExists = await DoctorSpecialization.findOne({ doctor: doctor_id, specialization: spcility_id });
    if (isExists) {
        await DoctorSpecialization.findOneAndUpdate({ _id: isExists._id }, { $set: { is_active: !isExists.is_active } });
        return res.json({ success: 1, message: `Specility ${isExists.is_active ? 'activated' : 'deactivted'} successfully` });
    } else {
        await DoctorSpecialization.create({ doctor: doctor_id, specialization: spcility_id });
        return res.json({ success: 1, message: "Specility Activated successfully" });
    }

}
exports.get_specility = async (req, res) => {
    const { doctor_id } = req.params;
    const isDoctorExists = await User.findOne({ role: 'Doctor', _id: doctor_id });
    if (!isDoctorExists) {
        return res.json({ success: 0, message: "Invalid therapiest", data: [] });
    }
    const resps = await DoctorSpecialization.find({ doctor: doctor_id, is_active: true });
    return res.json({ success: 1, message: "List of specilities", data: resps });
}
exports.getDoctorWithSpecialization = async (req, res) => {
    const { is_verified, keyword, sortBy, order, url, id, clinic, category, clinic_slug, languages = [], specility = [], mode = [] } = req.query;
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const perPage = Math.min(Math.max(parseInt(req.query.perPage, 10) || 10, 1), 100);

    try {
        const languagesArr = Array.isArray(languages) ? languages : languages.split(',').filter(Boolean);
        const specilityArr = Array.isArray(specility) ? specility : specility.split(',').filter(Boolean);
        const modeArr = Array.isArray(mode) ? mode : mode.split(',').filter(Boolean);

        const fdata = {
            "role": "Doctor",
        }
        if (req.user) {
            if (req.user.role == "User") {
                fdata['is_verified'] = true;
            } else {
                if (is_verified == "true") {
                    fdata['is_verified'] = true;
                }
                if (is_verified == "false") {
                    fdata['is_verified'] = false;
                }
            }
        } else {
            fdata['is_verified'] = true;
        }
        if (clinic && mongoose.Types.ObjectId.isValid(clinic)) {
            const findClinic = await User.findOne({ _id: clinic });
            if (findClinic) {
                inClinic(fdata, clinic);
            }
        }
        if (id) {
            if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ success: 0, message: "Invalid id", data: [] });
            fdata['_id'] = id
        }
        if (category) {
            fdata['category'] = { $in: category.split(',') }
        }
        if (clinic_slug) {
            const findClinic = await User.findOne({ slug: clinic_slug });
            if (!findClinic) {
                return res.json({ success: 0, message: "Clinic not found", data: [] });
            }
            inClinic(fdata, findClinic._id);
        }
        if (req.user) {
            if (req.user.role == "Clinic") {
                inClinic(fdata, req.user._id)
            }
        }
        if (languagesArr.length) {
            fdata['languages'] = { $in: languagesArr };
        }
        if (specilityArr.length > 0) {
            const finddoctors = await DoctorSpecialization.find({ specialization: { $in: specilityArr } });
            if (finddoctors.length > 0) {
                const docids = finddoctors.map(itm => itm.doctor);
                fdata['_id'] = { $in: docids };
            } else {
                return res.json({ success: 1, data: [], message: 'Not found', pagination: { perPage, page, totalPages: 1, totalDocs: 0 } })
            }

        }
        if (keyword) {
            const kw = String(keyword).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 100);
            fdata["$or"] = [
                { name: { $regex: kw, $options: "i" } },
                { email: { $regex: kw, $options: "i" } },
                { mobile: { $regex: kw, $options: "i" } },
            ];
        }
        if (modeArr.length) {
            fdata['mode'] = { $in: modeArr };
        }
        if (url) {
            const usr = await User.findOne({ slug: url }).lean();
            if (usr) {
                fdata['_id'] = usr._id;
            }
        }
        const SORTABLE = ["createdAt", "updatedAt", "name", "experience", "online_fee"];
        const sortField = SORTABLE.includes(sortBy) ? sortBy : "createdAt"; // default to "createdAt"
        const sortOrder = order == "DESC" ? -1 : 1;

        const totalDocs = await User.countDocuments(fdata);
        const totalPages = Math.ceil(totalDocs / perPage);
        const skip = (page - 1) * perPage;


        const isStaff = req.user && ['Admin', 'SubAdmin', 'Clinic'].includes(req.user.role);
        const hidden = isStaff ? '' : '-aadhaar_number -aadhaar_front -aadhaar_back -pan_number -pan_image -fcm_token';
        const doctors = await User.find(fdata).select(hidden).populate('category').populate('category_fee.category')
            .populate('clinic', 'name slug email mobile address profile_image coordinates city state pincode role')
            .populate('clinics', 'name slug email mobile address profile_image coordinates city state pincode role')
            .sort({ [sortField]: sortOrder }).skip(skip).limit(perPage);
        const pagination = { perPage, page, totalPages, totalDocs }
        return res.json({ success: 1, message: "List of doctors", data: doctors, pagination, sortOrder })
    } catch (error) {
        console.error("Error fetching doctor with specialization:", error);
        return res.status(500).json({ success: 0, message: "Internal server error", data: [] });
    }
}
exports.handleDoctorVerify = async (req, res) => {
    try {
        const { id } = req.params;
        if (!['Admin', 'Clinic'].includes(req.user.role)) {
            return res.status(403).json({ success: 0, message: "Invalid request" });
        }
        const dq = { _id: id, role: 'Doctor' };
        if (req.user.role === 'Clinic') dq.$or = [{ clinic: req.user._id }, { clinics: req.user._id }]; // a clinic can only verify its own doctors
        const doctor = await User.findOne(dq);
        if (!doctor) return res.status(404).json({ success: 0, message: "Doctor not found" });
        const isverified = !doctor.is_verified;
        const upresp = await User.findOneAndUpdate({ _id: id }, { $set: { is_verified: isverified } }, { new: true });
        return res.json({ success: 1, message: "Updated successfully", data: upresp });
    } catch (err) {
        return res.json({ success: 0, message: err.message })
    }
}


exports.deleteDoctor = async (req, res) => {
    try {
        if (req.user.role !== "Admin") {
            return res.status(403).json({ success: 0, message: "Unauthorized" });
        }
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: 0, message: "Invalid doctor ID" });
        }
        const doctor = await User.findOneAndDelete({ _id: id, role: "Doctor" });
        if (!doctor) {
            return res.status(404).json({ success: 0, message: "Doctor not found" });
        }
        return res.json({ success: 1, message: "Doctor deleted successfully", data: doctor });
    } catch (error) {
        return res.status(500).json({ success: 0, message: error.message });
    }
};
