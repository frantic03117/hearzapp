/** Product rules shared by the API and the product seeder. */

/** Kinds of products. Everything that is not in OTHER_TYPES (also the old "gadget") is a hearing aid. */
const PRODUCT_TYPES = ["Hearing aid", "CROS system", "Charger", "Accessory", "Care and batteries"];
const OTHER_TYPES = PRODUCT_TYPES.slice(1);
const isHearingAid = (type) => !OTHER_TYPES.includes(type);

const roundPrice = (n) => Math.round(n * 100) / 100;

/**
 * Values that follow from other fields of a variant:
 *  pieces         hearing aids in the pack, from the pack text ("2 hearing aids + charger" -> 2)
 *  price_per_aid  a pair costs about twice a single aid, so models are compared per hearing aid
 *  fitting_min/max  the hearing losses in dB HL it is made for, from the fitting range ("10 – 115 dB")
 */
function derived(variant) {
    const price = Number(variant.price);
    const pieces = Math.max(parseInt(String(variant.pack ?? ""), 10) || 1, 1);
    const range = String(variant.fitting_range ?? "").match(/(\d+)\D+(\d+)/);
    return {
        pieces,
        price_per_aid: price > 0 ? roundPrice(price / pieces) : null,
        fitting_min: range ? Number(range[1]) : null,
        fitting_max: range ? Number(range[2]) : null,
    };
}

/** First photo of the product, for variants that have none of their own. */
const productPhoto = (product) => (product.variants || []).find((v) => v.images?.length)?.images[0] ?? null;

const parseRange = (text) => {
    const m = String(text ?? "").match(/^\s*(\d+)\s*-\s*(\d+)\s*$/);
    return m ? { range: `${m[1]}-${m[2]}`, min: Number(m[1]), max: Number(m[2]) } : null;
};

/**
 * The configured price ranges, cheapest first, without gaps: `from` is included, `below` is not.
 * "15000-70000" and "71000-150000" leave out 70,500; it belongs to the lower range here.
 */
function priceRanges(settings) {
    const list = settings.map((s) => parseRange(s.media_value ?? s.title)).filter(Boolean).sort((a, b) => a.min - b.min);
    return list.map((r, i) => ({ ...r, from: i === 0 ? 0 : r.min, below: list[i + 1]?.min ?? Infinity }));
}

/** Query for the price per hearing aid; variants saved before that field existed use their price. */
function priceQuery({ from = 0, below = Infinity, max = null }) {
    const limits = { $gte: from };
    if (max !== null) limits.$lte = max;
    else if (below !== Infinity) limits.$lt = below;
    return { $or: [{ price_per_aid: limits }, { price_per_aid: null, price: limits }] };
}

module.exports = { PRODUCT_TYPES, OTHER_TYPES, isHearingAid, derived, productPhoto, parseRange, priceRanges, priceQuery };
