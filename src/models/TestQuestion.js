const { Schema, model } = require("mongoose");
const oschema = new Schema({
    option: String
})
const schema = new Schema({
    test_name: {
        type: Schema.Types.ObjectId,
        ref: "Setting"
    },
    test_for: {
        type: String,
        enum: ['All', 'Adult', 'Children'],
        default: 'All'
    },
    question: {
        type: String
    },
    option_key: {
        type: Schema.Types.ObjectId,
        ref: "VariantKey",
        default: null
    },
    options: [oschema],
}, { timestamps: true });
const { invalidateOnWrite } = require("../utils/memoCache");
schema.index({ test_name: 1, createdAt: 1 });
schema.index({ option_key: 1 });
invalidateOnWrite(schema, "questions"); // question lists are cached

module.exports = new model('TestQuestion', schema);