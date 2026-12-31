const { Schema, model } = require("mongoose");
const variantSchema = new Schema({
    sku: { type: String },
    color: { type: String },   // e.g., Black, White
    ha_style: {
        type: String
    },
    brand: String,          // e.g.,BTE, RIC, CIC, IIC
    connectivity: { type: String },            // e.g., Wired, Bluetooth 5.2
    rechargeable: { type: String },             // e.g., "8 hours", "30 hours with case"
    batteryLife: { type: String },             // e.g., "8 hours", "30 hours with case"
    chargingType: { type: String },            // e.g., USB-C, Micro-USB, Wireless
    noiseCancellation: { type: String },       // e.g., ANC, ENC, Passive
    microphone: { type: String },             // true if it has a mic
    waterResistance: { type: String },         // e.g., IPX4, IP67
    compatibility: { type: [String] },         // e.g., ["iOS", "Android", "Windows"]
    weight: { type: String },                  // e.g., "50g"
    warranty: { type: String },                // e.g., "1 year"
    inBoxContents: { type: [String] },         // e.g., ["Charging Case", "Cable", "Ear Tips"]
    // ---- hearing aid data of the manufacturers' price lists
    name: { type: String },                    // text of this choice, e.g. "Level 7 · 2 hearing aids + charger"
    model_level: { type: String },             // manufacturer's level or model, e.g. "440", "7", "SP"
    technology_level: { type: String },        // Basic, Advance, Premium, World's Best
    channels: { type: Number },
    fitting_range: { type: String },           // e.g. "10 – 115 dB"
    battery: { type: String },                 // e.g. "Lithium-ion", "Size 312"
    pack: { type: String },                    // starts with the number of hearing aids: "2 hearing aids + charger"
    price_list: { type: String },              // where the price comes from
    // worked out from pack, price and fitting_range when saving (services/products.js)
    pieces: { type: Number },
    price_per_aid: { type: Number },
    fitting_min: { type: Number },
    fitting_max: { type: Number },
    price: { type: Number },
    discountPrice: { type: Number },           // optional discount
    stock: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    images: [String]                           // array of image URLs for this variant
}, {
    _id: true,
    // extra specification fields configured under Form keys (form "Variant") are stored as-is
    strict: false
});
// Product-level specification table, e.g. { label: "Frequency range", value: "100 – 8000 Hz" }
const specSchema = new Schema({
    label: { type: String, trim: true },
    value: { type: String, trim: true },
    group: { type: String, trim: true, default: null }
}, { _id: false });
const schema = new Schema({
    slug: {
        type: String
    },
    title: {
        type: String
    },
    // "Hearing aid", "CROS system", "Charger", "Accessory", "Care and batteries" (services/products.js)
    product_type: {
        type: String,
        default: "Hearing aid"
    },
    category: [{
        type: Schema.Types.ObjectId,
        ref: 'Category',
        default: null
    }],
    short_description: {
        type: String
    },
    description: {
        type: String
    },
    variants: [variantSchema],
    specifications: [specSchema],
    brand: { type: String },
    tags: [String],
    price_list: { type: String },
    seed_key: { type: String },                // set by scripts/seed-products.js, so running it again finds the product
    isActive: { type: Boolean, default: true },
}, { timestamps: true });
schema.index({ seed_key: 1 }, { unique: true, partialFilterExpression: { seed_key: { $type: "string" } } });
module.exports = new model('Product', schema);