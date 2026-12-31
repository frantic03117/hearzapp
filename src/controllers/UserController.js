const { validDb } = require("../services/audiology");
const User = require("../models/User");
const OtpModel = require("../models/Otp");
const DoctorSpecialization = require("../models/DoctorSpecialization");
const { SECRET_KEY, OTP_IN_RESPONSE, PANEL_TOKEN_TTL } = require("../utils/config");
const N = require("../services/notifications");
const { verifyPassword, isHashed, hashPassword } = require("../utils/password");
const { escapeRegex } = require("../utils/response");
// Fields a user may never set on themselves through profile endpoints
const PROTECTED_FIELDS = ['role', 'roles', 'password', 'is_verified', 'is_deleted', 'jwt_token', 'fcm_token_admin', 'request_id', 'custom_request_id', '_id', 'createdAt', 'updatedAt'];
const SENSITIVE_PROJECTION = { password: 0, jwt_token: 0, aadhaar_number: 0, aadhaar_front: 0, aadhaar_back: 0, pan_number: 0, pan_image: 0, fcm_token: 0 };
const stripFields = (obj, fields) => { fields.forEach(f => delete obj[f]); return obj; };
/**
 * Admin sets a doctor's clinics: `clinics` (array or JSON string, first = primary) or legacy single `clinic`.
 * -> { data: { clinic, clinics } } | { data: {} } when nothing sent | { error }
 */
async function normalizeClinics(body) {
    let list;
    if (body.clinics !== undefined) {
        list = body.clinics;
        if (typeof list === 'string') { try { list = JSON.parse(list); } catch (_) { list = list ? list.split(',') : []; } }
        if (!Array.isArray(list)) return { error: 'clinics must be a list' };
    } else if (body.clinic !== undefined) {
        list = body.clinic ? [body.clinic] : [];
    } else return { data: {} };
    const ids = [...new Set(list.map(c => String(c && c._id ? c._id : c)).filter(Boolean))];
    if (ids.some(c => !mongoose.Types.ObjectId.isValid(c))) return { error: 'Invalid clinic' };
    const found = await User.countDocuments({ _id: { $in: ids }, role: 'Clinic' });
    if (found !== ids.length) return { error: 'One or more clinics were not found' };
    return { data: { clinic: ids[0] || null, clinics: ids } };
}
const jwt = require('jsonwebtoken');
const { default: mongoose } = require("mongoose");
const UserOfflinePrescription = require("../models/UserOfflinePrescription");
async function generateUniqueSlug(name) {
    const baseSlug = name
        .toLowerCase()
        .trim()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_-]+/g, '-')
        .replace(/^-+|-+$/g, '');

    let slug = baseSlug;
    let count = 1;
    const alreadusers = await User.find({ slug });
    // Check if the slug already exists
    count = alreadusers.length + 1;
    if (count > 1) {
        slug = `${slug}-${count}`;
    }


    return slug;
};
exports.send_otp = async (req, res) => {
    try {
        const mobile = req.body.mobile ? String(req.body.mobile) : '';
        if (!/^\d{10}$/.test(mobile)) {
            return res.json({ success: 0, errors: "Mobile is invalid", data: null })
        }
        const checkmobile = await User.findOne({ mobile: mobile });
        if (checkmobile) {
            if (['Admin', 'Clinic'].includes(checkmobile.role)) {
                return res.json({
                    errors: [{ 'message': 'Otp login  available to Users only' }],
                    success: 0,
                    data: [],
                    message: 'Otp login  available to Users only'
                })
            }
            if (checkmobile?.is_deleted) {
                return res.status(404).json({ success: 0, data: null, message: 'User Account deleted' });
            }
        }
        const otp = ['8888888888', '9999999999'].includes(mobile.toString()) ? '8888' : Math.floor(1000 + Math.random() * 9000);
        await OtpModel.deleteMany({ mobile: mobile });
        const item = await OtpModel.create({ mobile: mobile, otp: otp });
        // send_otp_mobile(mobile, otp)
        return res.json({
            errors: [],
            success: 1,
            // only expose minimal info about the account (never the full user document)
            user: checkmobile ? { _id: checkmobile._id, name: checkmobile.name, role: checkmobile.role } : null,
            // SECURITY: set OTP_IN_RESPONSE=false in .env as soon as the SMS gateway (send_otp_mobile) is enabled
            data: (OTP_IN_RESPONSE || ['8888888888', '9999999999'].includes(mobile)) ? otp : null,
            message: "Otp Send to Your Mobile Sucessfully."
        });
    } catch (err) {
        return res.json({
            errors: [{ 'message': err.message }],
            success: 0,
            data: [],
            message: err.message
        })
    }
}
exports.verify_otp = async (req, res) => {
    try {
        const mobile = String(req.body.mobile ?? '');
        const otp = String(req.body.otp ?? '');
        const fields = ['mobile', 'otp'];
        const emptyFields = fields.filter(field => !req.body[field]);
        if (emptyFields.length > 0) {
            return res.json({ success: 0, errors: 'The following fields are required:', fields: emptyFields });
        }
        // OTP is valid for 10 minutes only
        const item = await OtpModel.findOne({ mobile: mobile, otp: otp, is_verified: false, createdAt: { $gte: new Date(Date.now() - 10 * 60 * 1000) } });
        if (item) {
            await OtpModel.updateOne({ _id: item._id }, { $set: { is_verified: true } });
            let token = "";
            const userExists = await User.findOne({ mobile: mobile });
            if (userExists) {
                if (userExists?.is_deleted) {
                    return res.json({ data: [], success: 0, message: 'Account deleted' })
                }
                const tokenuser = {
                    _id: userExists._id,
                }
                token = jwt.sign({ user: tokenuser }, SECRET_KEY, { expiresIn: "30 days" });

                await User.findOneAndUpdate({ _id: userExists._id }, { $set: { jwt_token: token } });
                N.later(() => N.firstLogin(userExists));

            }
            return res.json({
                data: token,
                verification_id: item._id,
                is_exists: userExists ? true : false,
                success: 1,
                errors: [],
                message: userExists ? "Login Successfully" : "Otp Verified successfully"
            })
        } else {
            return res.json({
                data: null,
                is_exists: false,
                success: 0,
                errors: [{ message: "Invalid Otp" }],
                message: "Invalid otp"
            })
        }
    } catch (err) {
        return res.json({
            errors: [{ 'message': err.message }],
            success: 0,
            data: [],
            message: err.message
        })
    }
}
exports.update_profile = async (req, res) => {
    try {
        const id = req.params.id ?? req.user._id;
        const isSelf = id.toString() === req.user._id.toString();
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: 0, message: "Invalid user id", data: null });
        }
        // Only Admin (any user) or Clinic (its own doctors) may update somebody else
        if (!isSelf) {
            if (req.user.role === 'Clinic') {
                const own = await User.exists({ _id: id, $or: [{ clinic: req.user._id }, { clinics: req.user._id }] });
                if (!own) return res.status(403).json({ success: 0, message: "You are not allowed to update this user", data: null });
            } else if (!['Admin', 'SubAdmin'].includes(req.user.role)) {
                return res.status(403).json({ success: 0, message: "You are not allowed to update this user", data: null });
            }
        }
        const fields = ['name', 'email'];
        const emptyFields = fields.filter(field => !req.body[field]);
        if (emptyFields.length > 0) {
            return res.json({ success: 0, message: 'The following fields are required:' + emptyFields.join(','), fields: emptyFields });
        }
        const { mobile } = req.body;
        if (mobile) {
            const isMobileExists = await User.findOne({ mobile: mobile, _id: { $ne: id } });
            if (mobile?.toString().length != 10) {
                return res.json({ success: 0, message: "Mobile is not valid" })
            }

            if (isMobileExists) {
                return res.json({
                    errors: [{ 'message': "Mobile is already in use" }],
                    success: 0,
                    data: [],
                    message: "Mobile is already in use"
                })
            }
        }


        const data = {
            ...req.body
        }
        // Privilege escalation guard: role / password / verification can't be changed here (except by Admin)
        if (!data.password) delete data.password; // empty password field in edit forms = keep current
        if (req.user.role === 'Admin') {
            stripFields(data, PROTECTED_FIELDS.filter(f => !['is_verified', 'password'].includes(f)));
            const cl = await normalizeClinics(req.body);
            if (cl.error) return res.json({ success: 0, message: cl.error, data: null });
            delete data.clinics; Object.assign(data, cl.data);
        } else if (req.user.role === 'Clinic' && !isSelf) {
            stripFields(data, PROTECTED_FIELDS.filter(f => f !== 'password'));
            delete data.clinic; delete data.clinics;
        } else {
            stripFields(data, PROTECTED_FIELDS);
            delete data.clinic; delete data.clinics;
        }
        if (req.body.mode) {
            data['mode'] = typeof req.body.mode === 'string' ? JSON.parse(req.body.mode) : req.body.mode
        }
        if (req.body.category) {
            const ctg = typeof req.body.category === 'string' ? JSON.parse(req.body.category) : req.body.category;
            data['category'] = ctg.map(itm => itm._id);
            const parsedCategories = ctg;
            data['category_fee'] = parsedCategories.map(cat => ({
                category: cat._id,
                online_fee: cat.online_fee || 0,
                offline_fee: cat.offline_fee || 0
            }));
        }

        if (req.files?.profile_image) {
            data['profile_image'] = req.files.profile_image[0].path
        }
        if (req.files?.registration_certificate) {
            data['registration_certificate'] = req.files.registration_certificate[0].path
        }
        if (req.files?.graduation_certificate) {
            data['graduation_certificate'] = req.files.graduation_certificate[0].path
        }
        if (req.files?.post_graduation_certificate) {
            data['post_graduation_certificate'] = req.files.post_graduation_certificate[0].path
        }
        if (req.files?.mci_certificate) {
            data['mci_certificate'] = req.files.mci_certificate[0].path
        }
        if (req.files?.aadhaar_front) {
            data['aadhaar_front'] = req.files.aadhaar_front[0].path
        }
        if (req.files?.aadhaar_back) {
            data['aadhaar_back'] = req.files.aadhaar_back[0].path
        }
        if (req.files?.pan_image) {
            data['pan_image'] = req.files.pan_image[0].path
        }


        const userdata = await User.findOneAndUpdate({ _id: id }, { $set: data }, { new: true, runValidators: true });
        // const tokenuser = {
        //     _id: userdata._id,
        // }
        // const token = jwt.sign({ user: tokenuser }, SECRET_KEY, { expiresIn: "1 days" })
        return res.json({
            data: userdata,
            // token,
            success: 1,
            errors: [],
            message: "User created successfully"
        });

    } catch (err) {
        return res.json({
            errors: [{ 'message': err.message }],
            success: 0,
            data: [],
            message: err.message
        })
    }
}
exports.user_list = async (req, res) => {
    try {
        // SECURITY: the old code (re)created an Admin account with a hard-coded password on every call. Removed.
        const fdata = {
            role: { $nin: ["Admin", "Employee"] },
            is_deleted: false
        };

        const {
            type,
            keyword,
            exportdata,
            status,
            id,
            url,
            longitude,
            latitude,
            maxDistance = 5000,
            sort = "updatedAt",
            order,
            name,
            email,
            mobile,
            createdFrom,
            createdTo,
            hasAppointments,
            noAppointments,
            hasMedicalTest,
            noMedicalTest,
        } = req.query;

        if (longitude && latitude) {
            fdata["coordinates"] = {
                $near: {
                    $geometry: {
                        type: "Point",
                        coordinates: [parseFloat(longitude), parseFloat(latitude)],
                    },
                    $maxDistance: parseInt(maxDistance),
                },
            };
        }

        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const perPage = Math.min(Math.max(parseInt(req.query.perPage, 10) || 10, 1), 500);
        const skip = (page - 1) * perPage;

        if (type) {
            const allowed = ["User", "Doctor", "Clinic"];
            const r = allowed.find(a => a.toLowerCase() === String(type).toLowerCase());
            if (!r) return res.status(400).json({ success: 0, message: "Invalid type", data: [] });
            fdata["role"] = r;
        }

        if (id) {
            if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ success: 0, message: "Invalid id", data: [] });
            fdata["_id"] = new mongoose.Types.ObjectId(id);
        }

        if (url) {
            fdata["slug"] = url;
        }

        if (req.user && req.user.role == "Clinic" && fdata.role !== "User") {
            fdata["$and"] = [{ $or: [{ clinic: req.user._id }, { clinics: req.user._id }] }];
        }

        if (keyword) {
            const kw = escapeRegex(keyword);
            fdata["$or"] = [
                { name: { $regex: kw, $options: "i" } },
                { email: { $regex: kw, $options: "i" } },
                { mobile: { $regex: kw, $options: "i" } },
            ];
            if (type?.toLowerCase() == "user") {
                delete fdata.$and;
            }
        }

        // 🔹 Extra filters from Drawer
        if (name) {
            fdata["name"] = { $regex: escapeRegex(name), $options: "i" };
        }
        if (email) {
            fdata["email"] = { $regex: escapeRegex(email), $options: "i" };
        }
        if (mobile) {
            fdata["mobile"] = { $regex: escapeRegex(mobile), $options: "i" };
        }
        if (createdFrom || createdTo) {
            fdata["createdAt"] = {};
            if (createdFrom) {
                fdata["createdAt"]["$gte"] = new Date(createdFrom);
            }
            if (createdTo) {
                fdata["createdAt"]["$lte"] = new Date(createdTo);
            }
        }
        const matchPipeline = [
            ...(hasAppointments === "true"
                ? [{ $match: { appointments: { $ne: [] } } }]
                : []),
            ...(noAppointments === "true"
                ? [{ $match: { appointments: { $size: 0 } } }]
                : []),
            ...(hasMedicalTest === "true"
                ? [{ $match: { medicalTests: { $ne: [] } } }]
                : []),
            ...(noMedicalTest === "true"
                ? [{ $match: { medicalTests: { $size: 0 } } }]
                : []),
        ];

        const resp = await User.aggregate([
            { $match: fdata },
            { $project: SENSITIVE_PROJECTION },
            {
                $lookup: {
                    from: "medicaltests",
                    localField: "_id",
                    foreignField: "user",
                    as: "medicalTests",
                },
            },
            {
                $lookup: {
                    from: "bookings",
                    let: { userId: "$_id" },
                    pipeline: [
                        {
                            $match: {
                                $expr: {
                                    $and: [
                                        { $eq: ["$user", "$$userId"] },
                                        { $ne: ["$status", "Cancelled"] },
                                        { $eq: ["$payment_status", "Success"] },
                                    ],
                                },
                            },
                        },
                    ],
                    as: "appointments",
                },
            },
            {
                $lookup: {
                    from: "carts",
                    let: { userId: "$_id" },
                    pipeline: [
                        {
                            $match: {
                                $expr: {
                                    $and: [
                                        { $eq: ["$user", "$$userId"] },
                                        { $eq: ["$is_ordered", "Ordered"] },
                                    ],
                                },
                            },
                        },
                    ],
                    as: "orders",
                },
            },
            ...matchPipeline, // ✅ Filtering first
            { $sort: { createdAt: -1 } },
            { $skip: skip },
            { $limit: parseInt(perPage) },
        ]);


        // const resp = await User.aggregate([
        //     { $match: fdata },
        //     { $sort: { created_at: -1 } },
        //     { $skip: skip },
        //     { $limit: parseInt(perPage) },
        //     {
        //         $lookup: {
        //             from: "medicaltests",
        //             localField: "_id",
        //             foreignField: "user",
        //             as: "medicalTests",
        //         },
        //     },
        //     {
        //         $lookup: {
        //             from: "bookings",
        //             let: { userId: "$_id" },
        //             pipeline: [
        //                 {
        //                     $match: {
        //                         $expr: {
        //                             $and: [
        //                                 { $eq: ["$user", "$$userId"] },
        //                                 { $ne: ["$status", "Cancelled"] },
        //                                 { $eq: ["$payment_status", "Success"] },
        //                             ],
        //                         },
        //                     },
        //                 },
        //             ],
        //             as: "appointments",
        //         },
        //     },
        //     {
        //         $lookup: {
        //             from: "carts",
        //             let: { userId: "$_id" },
        //             pipeline: [
        //                 {
        //                     $match: {
        //                         $expr: {
        //                             $and: [
        //                                 { $eq: ["$user", "$$userId"] },
        //                                 { $eq: ["$is_ordered", "Ordered"] },
        //                             ],
        //                         },
        //                     },
        //                 },
        //             ],
        //             as: "orders",
        //         },
        //     },          
        //     ...(hasAppointments === "true"
        //         ? [{ $match: { appointments: { $ne: [] } } }]
        //         : []),
        //     ...(noAppointments === "true"
        //         ? [{ $match: { appointments: { $size: 0 } } }]
        //         : []),
        //     ...(hasMedicalTest === "true"
        //         ? [{ $match: { medicalTests: { $ne: [] } } }]
        //         : []),
        //     ...(noMedicalTest === "true"
        //         ? [{ $match: { medicalTests: { $size: 0 } } }]
        //         : []),
        // ]);

        const totaldocs = await User.countDocuments(fdata);
        const totalPage = Math.ceil(totaldocs / perPage);
        const pagination = {
            page: parseInt(page),
            perPage: parseInt(perPage),
            totalPages: totalPage,
            totalDocs: totaldocs,
        };

        return res.json({
            success: 1,
            message: "list of users",
            data: resp,
            pagination,
        });
    } catch (err) {
        console.error(err);
        return res.status(500).json({
            errors: [{ message: "Internal server error" }],
            success: 0,
            data: [],
            message: "Internal server error",
        });
    }
};
// exports.store_profile = async (req, res) => {
//     try {
//         const fields = ['mobile', 'name'];
//         const emptyFields = fields.filter(field => !req.body[field]);
//         if (emptyFields.length > 0) {
//             return res.json({ success: 0, message: 'The following fields are required:' + emptyFields.join(','), fields: emptyFields });
//         }
//         const { name, email, mobile, role = "User" } = req.body;
//         if (!['Doctor', 'User'].includes(role)) {
//             return res.json({ success: 0, message: "Invalid role type", data: null })
//         }
//         let slug = await generateUniqueSlug(req.body.name);
//         if (req.body.city) {
//             slug = role + "-" + slug + "-in-" + req.body.city;
//         }
//         // if (!req.user) {
//         //     const checkIsMobileVerified = await OtpModel.findOne({ mobile: mobile, is_verified: true });
//         //     if (!checkIsMobileVerified) {
//         //         return res.json({ success: 0, message: "Mobile number is not verified" });
//         //     }
//         // }
//         // const ctg = JSON.parse(req.body.category);
//         // return res.json({ success: 0, message: ctg.map(itm => itm._id) })
//         const isMobileExists = await User.findOne({ mobile: mobile });
//         if (mobile.toString().length != 10) {
//             return res.json({ success: 0, message: "Mobile is not valid" })
//         }
//         if (isMobileExists) {
//             return res.json({
//                 errors: [{ 'message': "Mobile is already in use" }],
//                 success: 0,
//                 data: [],
//                 message: "Mobile is already in use"
//             })
//         }
//         const lastReuest = await User.findOne({ role }).sort({ request_id: -1 });
//         let new_request_id = 1;
//         if (lastReuest) {
//             new_request_id = lastReuest.request_id + 1
//         }
//         const prefix = role == "User" ? 'USER' : 'DOCTOR';
//         const data = {
//             ...req.body,
//             slug: slug.toLowerCase(),
//             request_id: new_request_id,
//             custom_request_id: prefix + String(new_request_id).padStart(10, '0'),
//             name: name,
//             mobile: mobile,
//             role: role,
//             mode: JSON.parse(req.body.mode)
//         }
//         if (role == "Doctor") {
//             data['clinic'] = req.body.clinic;
//             if (req.body.category) {
//                 const ctg = JSON.parse(req.body.category);
//                 data['category'] = ctg.map(itm => itm._id);
//                 const parsedCategories = JSON.parse(req.body.category);
//                 data['category_fee'] = parsedCategories.map(cat => ({
//                     category: cat._id,
//                     online_fee: cat.online_fee || 0,
//                     offline_fee: cat.offline_fee || 0
//                 }));
//             }
//         }
//         if (req.body.email) {
//             data['email'] = email.toLowerCase()
//         }

//         if (req.files) {
//             if (req.files?.profile_image) {
//                 data['profile_image'] = req.files.profile_image[0].path
//             }
//             if (req.files?.registration_certificate) {
//                 data['registration_certificate'] = req.files.registration_certificate[0].path
//             }
//             if (req.files?.graduation_certificate) {
//                 data['graduation_certificate'] = req.files.graduation_certificate[0].path
//             }
//             if (req.files?.post_graduation_certificate) {
//                 data['post_graduation_certificate'] = req.files.post_graduation_certificate[0].path
//             }
//             if (req.files?.mci_certificate) {
//                 data['mci_certificate'] = req.files.mci_certificate[0].path
//             }
//             if (req.files?.aadhaar_front) {
//                 data['aadhaar_front'] = req.files.aadhaar_front[0].path
//             }
//             if (req.files?.aadhaar_back) {
//                 data['aadhaar_back'] = req.files.aadhaar_back[0].path
//             }
//             if (req.files?.pan_image) {
//                 data['pan_image'] = req.files.pan_image[0].path
//             }
//         }
//         const resp = await User.create(data);
//         const tokenuser = {
//             _id: resp._id,
//         }
//         const doctor_id = resp._id;
//         if (req.body.specialization) {
//             const arr = JSON.parse(req.body.specialization);
//             arr.forEach(async itm => {
//                 await DoctorSpecialization.create({ doctor: doctor_id, specialization: itm });
//             })
//         }
//         const token = jwt.sign({ user: tokenuser }, SECRET_KEY, { expiresIn: "1 days" })

//         return res.json({ success: 1, token, message: "User created successfully", data: resp })


//     } catch (err) {
//         return res.json({
//             errors: [{ 'message': err.message }],
//             success: 0,

//             data: [],
//             message: err.message
//         })
//     }
// }
exports.store_profile = async (req, res) => {
    try {
        const requiredFields = ['mobile', 'name'];
        const emptyFields = requiredFields.filter(field => !req.body[field]);
        if (emptyFields.length > 0) {
            return res.json({
                success: 0,
                message: 'The following fields are required: ' + emptyFields.join(', '),
                fields: emptyFields
            });
        }

        const { name, email, role = "User" } = req.body;
        const mobile = String(req.body.mobile);
        const isStaff = req.user && ['Admin', 'Clinic'].includes(req.user.role);
        // public self-registration can never set password / verification / internal fields
        stripFields(req.body, PROTECTED_FIELDS.filter(f => f !== 'role' && !(isStaff && f === 'password')));
        if (!req.body.password) delete req.body.password;

        if (!['Doctor', 'User'].includes(role)) {
            return res.json({ success: 0, message: "Invalid role type", data: null });
        }

        let slug = await generateUniqueSlug(name);
        if (req.body.city) {
            slug = `${role}-${slug}-in-${req.body.city}`;
        }

        if (mobile.toString().length !== 10) {
            return res.json({ success: 0, message: "Mobile is not valid" });
        }

        const isMobileExists = await User.findOne({ mobile });
        if (isMobileExists) {
            return res.json({
                errors: [{ message: "Mobile is already in use" }],
                success: 0,
                data: [],
                message: "Mobile is already in use"
            });
        }

        const lastRequest = await User.findOne({ role }).sort({ request_id: -1 });
        const new_request_id = lastRequest ? lastRequest.request_id + 1 : 1;
        const prefix = role === "User" ? 'USER' : 'DOCTOR';

        const data = {
            ...req.body,
            slug: slug.toLowerCase(),
            request_id: new_request_id,
            custom_request_id: prefix + String(new_request_id).padStart(10, '0'),
            name,
            mobile,
            role,
            mode: req.body.mode ? (typeof req.body.mode === 'string' ? JSON.parse(req.body.mode) : req.body.mode) : null,
            // a self-registered doctor must be verified by Admin/Clinic before appearing anywhere
            is_verified: false
        };
        // Only Admin / Clinic (authenticated /register) may directly attach a clinic to a doctor
        delete data.clinics;
        if (!req.user || !['Admin', 'Clinic'].includes(req.user.role)) {
            delete data.clinic;
        } else if (req.user.role === 'Clinic') {
            data.clinic = req.user._id;
            data.clinics = [req.user._id];
        }

        if (role === "Doctor") {
            if (req.user && req.user.role === 'Admin') {
                const cl = await normalizeClinics(req.body);
                if (cl.error) return res.json({ success: 0, message: cl.error, data: null });
                Object.assign(data, { clinic: null, clinics: [] }, cl.data);
            }

            if (req.body.category) {
                const ctg = JSON.parse(req.body.category);
                data['category'] = ctg.map(itm => itm._id);
                data['category_fee'] = ctg.map(cat => ({
                    category: cat._id,
                    online_fee: cat.online_fee || 0,
                    offline_fee: cat.offline_fee || 0
                }));
            }
        }

        if (email) {
            data['email'] = String(email).toLowerCase().trim();
        }

        // Handle file uploads
        if (req.files) {
            const fileFields = [
                'profile_image', 'registration_certificate', 'graduation_certificate',
                'post_graduation_certificate', 'mci_certificate', 'aadhaar_front',
                'aadhaar_back', 'pan_image'
            ];
            fileFields.forEach(field => {
                if (req.files[field]) data[field] = req.files[field][0].path;
            });
        }

        const resp = await User.create(data);
        const doctor_id = resp._id;

        // Handle specialization if provided
        if (req.body.specialization) {
            const arr = JSON.parse(req.body.specialization);
            for (const itm of arr) {
                await DoctorSpecialization.create({ doctor: doctor_id, specialization: itm });
            }
        }

        const token = jwt.sign({ user: { _id: resp._id } }, SECRET_KEY, { expiresIn: "1d" });
        N.later(() => N.accountCreated(resp));

        return res.json({ success: 1, token, message: "User created successfully", data: resp });

    } catch (err) {
        console.error(err);
        return res.json({
            errors: [{ message: err.message }],
            success: 0,
            data: [],
            message: err.message
        });
    }
};
exports.admin_login = async (req, res) => {
    try {
        const fields = ['password', 'email'];
        const emptyFields = fields.filter(field => !req.body[field]);
        if (emptyFields.length > 0) {
            return res.json({ success: 0, message: 'The following fields are required:' + emptyFields.join(','), fields: emptyFields });
        }
        // force strings -> blocks {"$ne": null} style NoSQL injection
        const email = String(req.body.email).trim().toLowerCase();
        const password = String(req.body.password);
        const userfind = await User.findOne({
            email: { $regex: `^${escapeRegex(email)}$`, $options: 'i' },
            is_deleted: { $ne: true },
            role: { $in: ['Admin', 'SubAdmin', 'Employee', 'Clinic', 'Doctor'] }
        }).select('+password');
        if (!userfind || !verifyPassword(password, userfind.password)) {
            return res.status(401).json({ success: 0, message: "Invalid credentials", data: null });
        }
        // transparently migrate legacy plain-text password to a hash
        if (!isHashed(userfind.password)) {
            await User.updateOne({ _id: userfind._id }, { $set: { password: hashPassword(password) } });
        }
        const token = jwt.sign({ user: { _id: userfind._id } }, SECRET_KEY, { expiresIn: PANEL_TOKEN_TTL });
        return res.json({ success: 1, message: 'Login successfully', data: token, role: userfind.role });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: 'Internal server error', data: null });
    }
}
exports.my_profile = async (req, res) => {
    const user_id = req.user._id;
    const userfind = await User.findOne({ _id: user_id });
    return res.json({ data: userfind, success: 1, message: "Profile" })
}
exports.delete_user = async (req, res) => {
    try {
        const { id } = req.params;

        if (!id || !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: 0, message: "User ID is required" });
        }
        // Users may delete their own account; only Admin may delete others
        if (id.toString() !== req.user._id.toString() && req.user.role !== 'Admin') {
            return res.status(403).json({ success: 0, message: "You are not allowed to delete this user" });
        }

        // Find the user first
        const user = await User.findById(id);
        if (!user) {
            return res.status(404).json({ success: 0, message: "User not found" });
        }

        // Soft delete: move email & mobile to deleted_user and mark is_deleted
        const resp = await User.findByIdAndUpdate(
            id,
            {
                $set: {
                    is_deleted: true,

                    email: user?.email ? `deleted_${user._id}_${user.email}` : null,   // free original fields
                    mobile: user?.mobile ? `deleted_${user._id}_${user.mobile}` : null
                }
            },
            { new: true }
        );

        return res.json({
            success: 1,
            message: "User deleted successfully",
            data: resp
        });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error" });
    }
};
/**
 * POST /user/hearing-medical-report  (multipart: file + fields)
 * right_ear_db / left_ear_db: hearing level read from the report (dB HL, -10..120).
 * hl_degree: overall level – optional when an ear value is given (then the average of the ears).
 */
exports.uploadPrescription = async (req, res) => {
    try {
        const { session_id, description } = req.body;
        const userId = req.user?._id;
        if (!session_id || !mongoose.Types.ObjectId.isValid(session_id)) {
            return res.status(400).json({ success: 0, message: "Session is required" });
        }
        const right = validDb(req.body.right_ear_db);
        const left = validDb(req.body.left_ear_db);
        let overall = validDb(req.body.hl_degree);
        if (Number.isNaN(right)) return res.status(400).json({ success: 0, message: "Right ear (RT) must be between -10 and 120 dB HL" });
        if (Number.isNaN(left)) return res.status(400).json({ success: 0, message: "Left ear (LT) must be between -10 and 120 dB HL" });
        if (Number.isNaN(overall)) return res.status(400).json({ success: 0, message: "hl_degree must be between -10 and 120 dB HL" });
        if (overall === null) {
            const ears = [right, left].filter((v) => v !== null);
            if (!ears.length) {
                return res.status(400).json({ success: 0, message: "Enter the hearing level for the right ear (RT) and/or left ear (LT) in dB HL" });
            }
            overall = Math.round((ears.reduce((x, y) => x + y, 0) / ears.length) * 10) / 10;
        }
        if (!req.file) {
            return res.status(400).json({ success: 0, message: "File is required" });
        }
        const udata = {
            file: req.file.path,
            description,
            user: userId,
            hl_degree: overall,
            right_ear_db: right,
            left_ear_db: left,
            session_id: session_id
        }
        if (["Admin", "SubAdmin"].includes(req.user.role) && req.body.user && mongoose.Types.ObjectId.isValid(req.body.user)) {
            udata['user'] = req.body.user
        }
        const prescription = await UserOfflinePrescription.create(udata);
        return res.status(200).json({ success: 1, message: "Report uploaded successfully", data: prescription });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error" });
    }
};
exports.listPrescription = async (req, res) => {
    try {
        const uid = req.user.role === "Admin"
            ? req.query.user
            : req.user._id;

        if (!uid) {
            return res.status(400).json({
                success: 0,
                message: "User ID is required"
            });
        }

        // Fetch prescriptions
        const prescriptions = await UserOfflinePrescription.find({ user: uid })
            .populate("user", "name email")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: 1,
            message: "Prescriptions fetched successfully",
            data: prescriptions
        });

    } catch (err) {

        return res.status(500).json({
            success: 0,
            message: err.message
        });
    }
};
exports.deletePrescription = async (req, res) => {
    try {
        const id = req.params.id;
        const prescription = await UserOfflinePrescription.findById(id);
        if (!prescription) {
            return res.status(404).json({
                success: 0,
                message: "Prescription not found"
            });
        }
        if (req.user.role != "Admin" && prescription.user.toString() != req.user._id.toString()) {
            return res.status(403).json({
                success: 0,
                message: "Unauthorized to delete this prescription"
            });
        }
        await UserOfflinePrescription.findByIdAndDelete(id);
        return res.status(200).json({
            success: 1,
            message: "Prescription deleted successfully"
        });
    } catch (err) {
        return res.status(500).json({
            success: 0,
            message: err.message
        });
    }
};