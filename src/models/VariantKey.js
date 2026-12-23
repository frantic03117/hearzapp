const { Schema, model } = require("mongoose");

const schema = new Schema({
    form: String,
    label: String,
    key: String,
    type: String,
    order: {
        type: Number
    }
}, { timestamps: true });
const { invalidateOnWrite } = require("../utils/memoCache");
invalidateOnWrite(schema, "questions");

module.exports = new model('VariantKey', schema);