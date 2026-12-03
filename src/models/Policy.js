const { default: mongoose, Schema } = require("mongoose");
const policyschema = new Schema(
    {
        url: {
            type: String
        },
        title: {
            type: String
        },
        description: {
            type: String
        },
        // e.g. "1.0", "2.1"
        version: {
            type: String,
            default: "1.0"
        },
        // date from which this version of the policy applies
        effective_from: {
            type: Date,
            default: null
        },
        is_active: {
            type: Boolean,
            default: true
        }
    }, { timestamps: true }
);
const emmodule = mongoose.model('Policy', policyschema);
module.exports = emmodule;
