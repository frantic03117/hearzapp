const { Schema, model } = require("mongoose");
const { hashPassword, isHashed } = require("../utils/password");

const schema = new Schema({
    request_id: {
        type: Number,
        default: 0
    },
    custom_request_id: {
        type: String
    },
    slug: {
        type: String,

    },
    profile_image: {
        type: String,
        trim: true
    },
    name: {
        type: String,
        trim: true,
        default: null
    },
    email: {
        type: String,
        default: null
    },
    mobile: {
        type: String,
        default: null
    },
    gender: {
        type: String,
        default: null
    },
    dob: {
        type: Date
    },
    profession: {
        type: String
    },
    marital_status: {
        type: String
    },
    address: {
        type: String
    },
    about_yourself: {
        type: String
    },
    refer_by: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    category: {
        type: [
            {
                type: Schema.Types.ObjectId,
                ref: 'Setting'
            }
        ],
        default: []
    },
    category_fee: [
        {
            category: {
                type: Schema.Types.ObjectId,
                ref: "Setting",
                default: null
            },
            online_fee: {
                type: Number,
                default: null
            },
            offline_fee: {
                type: Number,
                default: null
            }
        }
    ],
    ref_code: {
        type: String
    },
    role: {
        type: String,
        enum: ['User', 'Doctor', 'Employee', 'Admin', 'SubAdmin', 'Clinic'],
        default: null
    },
    roles: {
        type: Schema.Types.ObjectId,
        ref: 'Role',
        default: null
    },
    password: {
        type: String,
        default: null,
        select: false
    },
    clinic: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null
    },
    // Doctors can work at several clinics. `clinic` stays as the primary one (= clinics[0]).
    clinics: {
        type: [{ type: Schema.Types.ObjectId, ref: "User" }],
        default: undefined,
        index: true
    },
    online_fee: {
        type: Number
    },
    mci_number: {
        type: String
    },
    coordinates: {
        type: { type: String, default: "Point" },
        coordinates: {
            type: [Number],
            index: "2dsphere"
        }
    },
    state: {
        type: Schema.Types.ObjectId,
        ref: "Setting",
        default: null
    },
    city: {
        type: Schema.Types.ObjectId,
        ref: "Setting",
        default: null
    },
    pincode: {
        type: String,
    },
    languages: {
        type: [String]
    },
    mode: {
        type: [String]
    },
    experience: {
        type: String
    },
    educational_qualification: {
        type: String
    },
    registration_certificate: {
        type: String
    },
    graduation_certificate: {
        type: String
    },
    post_graduation_certificate: {
        type: String
    },
    mci_certificate: {
        type: String
    },
    aadhaar_number: {
        type: String
    },
    aadhaar_front: {
        type: String
    },
    aadhaar_back: {
        type: String
    },
    pan_number: {
        type: String
    },
    pan_image: {
        type: String
    },
    fcm_token: {
        type: String
    },
    is_deleted: {
        type: Boolean,
        default: false
    },
    jwt_token: {
        type: String,
        select: false
    },
    is_verified: {
        type: Boolean,
        default: false
    }

}, { timestamps: true });

// Always store passwords hashed (also upgrades legacy plain-text passwords when they are re-saved)
schema.pre('save', function (next) {
    if (this.isModified('password') && this.password && !isHashed(this.password)) {
        this.password = hashPassword(this.password);
    }
    next();
});
function hashInUpdate(next) {
    const update = this.getUpdate() || {};
    const target = update.$set || update;
    if (target.password && !isHashed(target.password)) {
        target.password = hashPassword(target.password);
    }
    next();
}
schema.pre('findOneAndUpdate', hashInUpdate);
schema.pre('updateOne', hashInUpdate);
schema.pre('updateMany', hashInUpdate);

// Never serialise secrets in any API response
schema.set('toJSON', {
    transform: (doc, ret) => {
        delete ret.password;
        delete ret.jwt_token;
        return ret;
    }
});

module.exports = new model('User', schema);