const { Schema, model } = require("mongoose");
const { hashPassword, isHashed } = require("../utils/password");

// Panel staff (Admin / SubAdmin / Employee) – kept separate from app users, doctors and clinics
const schema = new Schema({
    name: {
        type: String,
        trim: true,
        required: true
    },
    email: {
        type: String,
        trim: true,
        lowercase: true,
        required: true,
        unique: true
    },
    mobile: {
        type: String,
        default: null
    },
    password: {
        type: String,
        required: true,
        select: false
    },
    role: {
        type: String,
        enum: ['Admin', 'SubAdmin', 'Employee'],
        default: 'Admin'
    },
    profile_image: {
        type: String,
        default: null
    },
    is_active: {
        type: Boolean,
        default: true
    },
    last_login_at: {
        type: Date,
        default: null
    },
    // _id of the old User document this admin was migrated from (keeps old tokens working)
    legacy_user_id: {
        type: Schema.Types.ObjectId,
        default: null,
        index: true
    }
}, { timestamps: true });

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

schema.set('toJSON', {
    transform: (doc, ret) => {
        delete ret.password;
        return ret;
    }
});

module.exports = model('Admin', schema);
