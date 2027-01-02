/**
 * Saves the products of the manufacturers' price lists (src/seed/products):
 * Starkey, Signia, Widex, Beltone, ReSound, Phonak and Unitron.
 *
 *   npm run seed-products -- --dry-run          shows what would be saved, writes nothing
 *   npm run seed-products                       adds the products that are not there yet
 *   npm run seed-products -- --brand signia     only this brand (or "starkey,widex")
 *   npm run seed-products -- --hidden           new products stay hidden until you switch them on in the admin panel
 *   npm run seed-products -- --brand phonak,unitron --approved
 *                                               shows these brands in the app. They are saved hidden, because Sonova
 *                                               wants to give written approval before its products are shown online
 *   npm run seed-products -- --update           also writes changed prices and new variants into products saved earlier
 *
 * Safe to run again. Photos, stock, offer prices, texts and hidden products you changed in the admin panel are kept.
 */
require("dotenv").config();
const mongoose = require("mongoose");
const { MONGO_URL } = require("../src/utils/config");
const Product = require("../src/models/Product");
const Category = require("../src/models/Category");
const Setting = require("../src/models/Setting");
const VariantKey = require("../src/models/VariantKey");
const { LISTS, CATEGORY, buildProducts } = require("../src/seed/products/build");

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => { const i = args.indexOf(`--${name}`); return i > -1 ? args[i + 1] : undefined; };
const dry = flag("dry-run");

/** Product fields of the admin form. "select" options are settings of the same type. */
const FORM_KEYS = [
    ["name", "Variant name", "text"], ["model_level", "Model level", "text"], ["technology_level", "Technology level", "select"], ["pack", "Pack", "select"],
    ["channels", "Channels", "number"], ["fitting_range", "Fitting range", "text"], ["battery", "Battery", "text"],
];
const OPTIONS = { ha_style: ["ITE"], pack: [...new Set(buildProducts().flatMap((p) => p.variants.map((v) => v.pack)).filter(Boolean))].sort(), waterResistance: ["IP68"], brand: Object.values(LISTS).map((l) => l.brand), technology_level: ["Basic", "Advance", "Premium", "World's Best"] };
/** Variant fields that come from the price list and are renewed by --update */
const LIST_FIELDS = ["name", "model_level", "technology_level", "pack", "pieces", "price", "price_per_aid", "channels", "fitting_range", "fitting_min", "fitting_max", "battery", "warranty", "price_list"];

const slugify = (text) => text.toLowerCase().normalize("NFKD").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sameText = (text) => ({ $regex: `^\\s*${escapeRegex(text)}\\s*$`, $options: "i" });

async function saveSetup(log) {
    const form = (await VariantKey.findOne({ form: { $in: ["Product", "Variant"] } }).sort({ createdAt: 1 }).lean())?.form || "Product";
    let order = (await VariantKey.findOne({ form }).sort("-order").lean())?.order || 0;
    for (const [key, label, type] of FORM_KEYS) {
        if (await VariantKey.exists({ form: { $in: ["Product", "Variant"] }, key })) continue;
        log.push(`form key "${label}"`);
        if (!dry) await VariantKey.create({ form, key, label, type, order: ++order });
    }
    for (const [type, options] of Object.entries(OPTIONS)) {
        for (const media_value of options) {
            if (await Setting.exists({ type, media_value: sameText(media_value) })) continue;
            log.push(`option "${media_value}" (${type})`);
            if (!dry) await Setting.create({ type, media_value, title: media_value });
        }
    }
    const categories = {};
    for (const [type, title] of Object.entries(CATEGORY)) {
        let category = await Category.findOne({ title: sameText(title) }).select("_id").lean();
        if (!category) {
            log.push(`category "${title}"`);
            if (!dry) category = await Category.create({ title, slug: slugify(title) });
        }
        categories[type] = category?._id;
    }
    return categories;
}

async function freeSlug(title) {
    const base = slugify(title);
    let slug = base;
    for (let n = 2; await Product.exists({ slug }); n++) slug = `${base}-${n}`;
    return slug;
}

/** Writes changed prices and missing variants into a saved product. Returns what changed. */
function renew(product, fresh) {
    const changes = [];
    for (const v of fresh.variants) {
        const old = product.variants.find((x) => x.sku === v.sku);
        if (!old) {
            product.variants.push(v);
            changes.push(`${v.sku}: new, ₹${v.price}`);
            continue;
        }
        if (old.price !== v.price) changes.push(`${v.sku}: ₹${old.price} -> ₹${v.price}`);
        for (const field of LIST_FIELDS) if (v[field] !== undefined && old.get(field) !== v[field]) old.set(field, v[field]);
        if (old.discountPrice > v.price) changes.push(`${v.sku}: offer price ₹${old.discountPrice} is higher than the new price, please check`);
    }
    for (const old of product.variants) {
        if (!fresh.variants.some((v) => v.sku === old.sku)) changes.push(`${old.sku}: not in the price list, left as it is`);
    }
    if (product.price_list !== fresh.price_list) product.price_list = fresh.price_list;
    return changes;
}

(async () => {
    const unknownArg = args.find((a) => a.startsWith("--") && !["--dry-run", "--brand", "--hidden", "--update", "--approved"].includes(a));
    if (unknownArg) throw new Error(`Unknown option ${unknownArg}`);
    const brands = flag("brand") ? String(value("brand") ?? "").toLowerCase().split(",").map((b) => b.trim()).filter(Boolean) : Object.keys(LISTS);
    const wrong = brands.filter((b) => !LISTS[b]);
    if (!brands.length || wrong.length) throw new Error(`--brand must be one of: ${Object.keys(LISTS).join(", ")}`);

    if (flag("approved") && (!flag("brand") || brands.some((b) => !LISTS[b].approval))) throw new Error("--approved needs --brand with the brands that gave their approval, e.g. --brand phonak,unitron --approved");
    if (flag("approved") && flag("hidden")) throw new Error("Use --approved or --hidden, not both");

    const needsApproval = new Map(Object.values(LISTS).filter((l) => l.approval).map((l) => [l.brand, l.approval]));
    const products = buildProducts(brands);
    await mongoose.connect(MONGO_URL);
    console.log(`Database "${mongoose.connection.name}"${dry ? " (dry run, nothing is written)" : ""}`);

    const setup = [];
    const categories = await saveSetup(setup);
    if (setup.length) console.log(`Added for the product form: ${setup.join(", ")}`);

    const saved = new Map((await Product.find({ seed_key: { $in: products.map((p) => p.seed_key) } })).map((p) => [p.seed_key, p]));
    const count = { added: 0, variants: 0, hidden: 0, shown: 0, changed: 0, same: 0 };
    // the shop shows the newest first, so the last one in the list is saved first
    for (const p of [...products].reverse()) {
        const old = saved.get(p.seed_key);
        if (old) {
            if (flag("approved") && !old.isActive) {
                if (!dry) await Product.updateOne({ _id: old._id }, { isActive: true });
                count.shown++;
            }
            const changes = flag("update") ? renew(old, p) : [];
            const modified = flag("update") && old.isModified();
            if (modified && !dry) await old.save();
            if (changes.length) console.log(`  ${p.title}\n    ${changes.join("\n    ")}`);
            count[modified ? "changed" : "same"]++;
            continue;
        }
        count.added++;
        count.variants += p.variants.length;
        const isActive = !flag("hidden") && (flag("approved") || !needsApproval.has(p.brand));
        if (!isActive) count.hidden++;
        if (dry) {
            const prices = p.variants.map((v) => v.price);
            console.log(`  + ${p.title} [${p.product_type}] ${p.variants.length} variant(s), ₹${Math.min(...prices)} – ₹${Math.max(...prices)}${isActive ? "" : " (hidden)"}`);
        } else {
            await Product.create({ ...p, slug: await freeSlug(p.title), category: categories[p.product_type] ? [categories[p.product_type]] : [], isActive });
        }
    }
    console.log(`${dry ? "Would add" : "Added"} ${count.added} products with ${count.variants} variants${count.hidden ? ` (${count.hidden} of them hidden)` : ""}. ${flag("approved") ? `Shown now: ${count.shown}. ` : ""}Changed: ${count.changed}. Already there: ${count.same}.`);
    if (count.same && !flag("update")) console.log("Use --update to write new prices into products that are already there.");
    if (!flag("approved")) for (const [brand, why] of needsApproval) if (products.some((p) => p.brand === brand)) console.log(`${brand}: new products are saved hidden. ${why}.`);
    await mongoose.disconnect();
})().catch(async (e) => {
    console.error(`Not finished: ${e.message}`);
    await mongoose.disconnect().catch(() => { });
    process.exit(1);
});
