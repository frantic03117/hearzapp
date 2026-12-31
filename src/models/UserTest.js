const { Schema, model } = require("mongoose");
const { randomUUID } = require('crypto');
const keyValueSchema = new Schema({
    key_name: {
        type: String,
        required: true,
        trim: true
    },
    key_value: {
        type: Schema.Types.Mixed,
        refPath: 'keys.refModel'
    },
    refModel: {
        type: String,
        required: false
    }
}, { _id: false });
const schema = new Schema({
    // the account the test is taken from
    user: {
        type: Schema.Types.ObjectId,
        ref: "User"
    },
    // the person who is tested, when it is someone else ("For others")
    patient: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null
    },
    for_self: {
        type: String,
        enum: ['Yes', 'No'],
        default: "Yes"
    },
    relation: {
        type: String,
        trim: true,
        maxlength: 50
    },
    session_id: {
        type: String,
        unique: true,
        default: () => `TS-${randomUUID().split('-')[0].toUpperCase()}` //
    },
    filters: [keyValueSchema]
}, { timestamps: true });
schema.index({ user: 1, updatedAt: -1 });
schema.index({ patient: 1, updatedAt: -1 });

module.exports = new model('UserTest', schema);