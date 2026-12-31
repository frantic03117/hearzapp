const { Schema, model } = require("mongoose");

const schema = new Schema({
    parent: {
        type: Schema.Types.ObjectId,
        ref: "Setting",
        default: null
    },
    slug: {
        type: String
    },
    title: {
        type: String
    },
    type: {
        type: String
    },
    media_value: {
        type: String
    },
    file: {
        type: String
    },
    short_description: String,
    description: String,
    isActive: {
        type: Boolean,
        default: true
    }
}, { timestamps: true });

const { invalidateOnWrite } = require("../utils/memoCache");
schema.index({ type: 1, createdAt: 1 });
schema.index({ parent: 1, createdAt: 1 }); // difficulties of a lifestyle group
invalidateOnWrite(schema, "questions"); // question options come from settings

module.exports = new model('Setting', schema);