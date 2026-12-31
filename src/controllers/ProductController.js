const { default: mongoose } = require("mongoose");
const Cart = require("../models/Cart");
const Product = require("../models/Product");
const Setting = require("../models/Setting");
const UserTest = require("../models/UserTest");
const VariantKey = require("../models/VariantKey");
async function generateUniqueSlug(name) {
    const baseSlug = name
        .toLowerCase()
        .trim()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_-]+/g, '-')
        .replace(/^-+|-+$/g, '');

    let slug = baseSlug;
    let count = 1;
    const alreadusers = await Product.find({ slug });
    // Check if the slug already exists
    count = alreadusers.length + 1;
    if (count > 1) {
        slug = `${slug}-${count}`;
    }
    return slug;
}
// Manual validation function
const validateProduct = (data) => {
    const errors = [];

    if (!data.title) errors.push({ field: "title", message: "Title is required." });
    if (!data.variants || !Array.isArray(data.variants) || !data.variants.length) {
        errors.push({ field: "variants", message: "At least one variant is required." });
    } else {
        data.variants.forEach((v, i) => {
            if (!v.sku) errors.push({ field: `variants[${i}].sku`, message: "SKU is required." });
            if (!v.price || isNaN(v.price)) {
                errors.push({ field: `variants[${i}].price`, message: "Price must be a valid number." });
            }
        });
    }

    return errors;
};

const escRe = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 100);
const parseJson = (v, fallback) => {
    if (typeof v !== "string") return v ?? fallback;
    try { return JSON.parse(v); } catch (_) { return fallback; }
};
// Only plain product fields can be written (no _id / timestamps / slug injection)
function productFields(body) {
    const out = {};
    if (body.title !== undefined) out.title = String(body.title).trim().slice(0, 200);
    for (const k of ["short_description", "description", "brand", "product_type"]) {
        if (body[k] !== undefined) out[k] = String(body[k]).slice(0, k === "description" ? 50000 : 1000);
    }
    if (body.category !== undefined) {
        const cats = parseJson(body.category, []);
        out.category = (Array.isArray(cats) ? cats : [cats]).filter((c) => mongoose.Types.ObjectId.isValid(c));
    }
    if (body.tags !== undefined) {
        const tags = parseJson(body.tags, String(body.tags).split(","));
        out.tags = (Array.isArray(tags) ? tags : []).map((t) => String(t).trim()).filter(Boolean).slice(0, 30);
    }
    if (body.specifications !== undefined) {
        const specs = parseJson(body.specifications, []);
        out.specifications = (Array.isArray(specs) ? specs : [])
            .map((sp) => ({ label: String(sp?.label ?? "").trim().slice(0, 100), value: String(sp?.value ?? "").trim().slice(0, 500), group: sp?.group ? String(sp.group).trim().slice(0, 60) : null }))
            .filter((sp) => sp.label && sp.value)
            .slice(0, 100);
    }
    if (body.isActive !== undefined) out.isActive = body.isActive === true || body.isActive === "true";
    if (body.variants !== undefined) {
        const variants = parseJson(body.variants, null);
        out.variants = Array.isArray(variants)
            ? variants.map((v) => {
                const clean = {};
                for (const [k, val] of Object.entries(v || {})) {
                    if (k.startsWith("$") || k.includes(".") || ["__v", "createdAt", "updatedAt"].includes(k)) continue;
                    clean[k] = val;
                }
                if (clean._id && !mongoose.Types.ObjectId.isValid(clean._id)) delete clean._id;
                if (clean.id) delete clean.id;
                for (const n of ["price", "discountPrice", "stock"]) {
                    if (clean[n] !== undefined && clean[n] !== "") clean[n] = Number(clean[n]);
                    else delete clean[n];
                }
                return clean;
            })
            : variants;
    }
    return out;
}
function filesByVariant(files) {
    const map = {};
    for (const file of files || []) {
        const match = file.fieldname.match(/^variantImages(\d+)$/);
        if (match) (map[match[1]] = map[match[1]] || []).push(file.path);
    }
    return map;
}

// Create Product
exports.createProduct = async (req, res) => {
    try {
        // Parse FormData fields manually if sent as stringified JSON
        const productData = productFields(req.body);
        const errors = validateProduct(productData);
        if (errors.length > 0) return res.status(400).json({ success: 0, message: errors[0].message, data: null, errors });
        const uploads = filesByVariant(req.files);
        productData.variants = productData.variants.map((variant, idx) => ({ ...variant, images: uploads[idx] || [] }));
        const slug = await generateUniqueSlug(productData.title);
        const product = await Product.create({ ...productData, slug });
        return res.status(201).json({ data: product, success: 1, message: "Product created successfully" });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
};
function safeJsonParse(str) {
    try {
        return JSON.parse(str);
    } catch (e) {
        try {
            const fixed = str.replace(/'/g, '"');
            return JSON.parse(fixed);
        } catch (e2) {
            return null;
        }
    }
}

// Get All Products
exports.getProducts = async (req, res) => {
    try {
        const {
            page = 1,
            perPage = 10,
            id,
            slug,
            vfilters,
            price_min,
            price_max,
            session_id,
            keyword
        } = req.query;

        const fdata = {}; // main query


        // ----- DIRECT PRODUCT FILTERS -----
        if (id) {
            if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ success: 0, message: "Invalid id", data: [] });
            fdata["_id"] = id;
        }
        if (slug) fdata["slug"] = String(slug);

        // 🔍 Keyword Search
        if (keyword && String(keyword).trim() !== "") {
            const kw = escRe(String(keyword).trim());
            fdata["$or"] = [
                { title: { $regex: kw, $options: "i" } },
                { slug: { $regex: kw, $options: "i" } },
                { brand: { $regex: kw, $options: "i" } },
                { "variants.sku": { $regex: kw, $options: "i" } }
            ];
        }
        if (req.query.status === "active") fdata["isActive"] = true;
        if (req.query.status === "inactive") fdata["isActive"] = false;
        if (req.query.category && mongoose.Types.ObjectId.isValid(req.query.category)) fdata["category"] = req.query.category;

        // ----- ALLOWED VARIANT KEYS -----
        // the form is called "Product" on the live server, "Variant" on older ones; with the wrong name
        // every filter except the price was ignored
        const allowedKeys = await VariantKey.find({ form: { $in: ["Variant", "Product"] } })
            .select("key")
            .lean();
        const allowedKeySet = new Set(allowedKeys.map(k => k.key));

        // ----- VARIANT FILTERS -----
        let variantFilter = {};

        // ----- HANDLE vfilters from query -----
        if (vfilters) {
            const parsedFilters = safeJsonParse(vfilters);

            if (!parsedFilters) {
                return res.status(400).json({
                    success: 0,
                    message: "Invalid vfilters format, must be valid JSON",
                });
            }


            Object.keys(parsedFilters).forEach((key) => {
                if (!allowedKeySet.has(key)) return;

                const value = parsedFilters[key];

                // PRICE RANGE
                if (key === "price_range" && typeof value === "string") {
                    const [minStr, maxStr] = value.split("-");
                    const min = parseInt(minStr.trim());
                    const max = parseInt(maxStr.trim());

                    if (!isNaN(min) && !isNaN(max)) {
                        variantFilter.price = { $gte: min, $lte: max };
                    }
                    return;
                }

                // ARRAY (an empty one means no filter)
                if (Array.isArray(value) && !value.length) return;
                if (Array.isArray(value)) {
                    variantFilter[key] = { $in: value };
                    return;
                }

                // CSV → array
                if (typeof value === "string" && value.includes(",")) {
                    variantFilter[key] = {
                        $in: value.split(",").map(v => v.trim())
                    };
                    return;
                }

                variantFilter[key] = value;
            });
            if (parsedFilters.price_range) {

                let ranges = parsedFilters.price_range;

                // Case 1: comma-separated string → convert to array
                if (typeof ranges === "string" && ranges.includes(",")) {
                    ranges = ranges.split(",").map(r => r.trim());
                }

                // Case 2: single string → convert to array of one item
                if (typeof ranges === "string") {
                    ranges = [ranges];
                }

                // Now ranges is ALWAYS an array
                let orConditions = [];

                ranges.forEach(range => {
                    if (!range.includes("-")) return; // skip invalid

                    const [minStr, maxStr] = range.split("-");
                    const min = parseInt(minStr.trim());
                    const max = parseInt(maxStr.trim());

                    if (!isNaN(min) && !isNaN(max)) {
                        orConditions.push({ price: { $gte: min, $lte: max } });
                    }
                });

                // Apply OR condition only if at least one valid range
                if (orConditions.length > 0) {
                    variantFilter.$or = orConditions;
                }
            }

        }


        // ----- ADDITIONAL PRICE FILTER -----
        if (price_min || price_max) {
            variantFilter.price = {};
            if (price_min) variantFilter.price.$gte = Number(price_min);
            if (price_max) variantFilter.price.$lte = Number(price_max);
        }


        // ----- SESSION FILTERS -----
        if (session_id) {
            const session = await UserTest.findOne({ _id: session_id }).lean();

            if (session && Array.isArray(session.filters)) {
                session.filters.forEach((f) => {
                    if (!f.key_name || !f.key_value) return;
                    if (!allowedKeySet.has(f.key_name)) return;

                    let value = f.key_value;

                    // 🔹 Case 1: value is comma-separated string → convert to array
                    if (typeof value === "string" && value.includes(",")) {
                        value = value.split(",").map(v => v.trim());
                    }

                    // 🔹 Case 2: array → use $in
                    if (Array.isArray(value) && !value.length) return;
                    if (Array.isArray(value)) {
                        variantFilter[f.key_name] = { $in: value };
                        return;
                    }

                    // 🔹 Case 3: normal string → direct match
                    variantFilter[f.key_name] = value;
                });
            }

        }


        // ----- APPLY VARIANT FILTER -----
        if (Object.keys(variantFilter).length > 0) {
            fdata["variants"] = { $elemMatch: variantFilter };
        }


        // ----- PAGINATION -----
        const pageNo = Math.max(parseInt(page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(perPage, 10) || 10, 1), 200);
        const totalDocs = await Product.countDocuments(fdata);
        const totalPages = Math.max(Math.ceil(totalDocs / limit), 1);
        const skip = (pageNo - 1) * limit;


        // ----- FETCH PRODUCTS -----
        const products = await Product.find(fdata)
            .populate("category")
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean();


        // ----- ADD WISHLIST FLAG -----
        let productsWithWishlist = products;

        if (req.user) {
            const wishlisted = await Cart.find({
                user: req.user._id,
                cart_status: "Wishlist",
            });

            const wishIds = wishlisted.map((w) => w.product.toString());

            productsWithWishlist = products.map((prod) => ({
                ...prod,
                is_wishlist: wishIds.includes(prod._id.toString())
            }));
        }


        // ----- RESPONSE -----
        return res.status(200).json({
            success: 1,
            message: "List of products",
            data: productsWithWishlist,
            pagination: {
                page: pageNo,
                perPage: limit,
                totalDocs,
                totalPages,
            }
        });

    } catch (err) {
        console.error("getProducts error:", err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: [] });
    }
};


/**
 * GET /product/price-list?styles=RIC,BTE
 * Every active hearing aid model with its price, in the price ranges of the settings ("price_range").
 * A price between two ranges belongs to the lower one. `suits` = its style is one of `styles` (null when unknown).
 */
exports.priceList = async (req, res) => {
    try {
        const styles = String(req.query.styles ?? "").split(",").map((x) => x.trim().toUpperCase()).filter(Boolean).slice(0, 10);
        const [products, settings] = await Promise.all([
            Product.find({ isActive: { $ne: false } }).select("title brand variants").limit(2000).lean(),
            Setting.find({ type: "price_range", isActive: { $ne: false } }).select("media_value title").lean(),
        ]);
        const ranges = settings
            .map((x) => String(x.media_value ?? x.title ?? "").match(/^\s*(\d+)\s*-\s*(\d+)\s*$/))
            .filter(Boolean)
            .map((m) => ({ range: `${m[1]}-${m[2]}`, min: Number(m[1]), max: Number(m[2]), models: [] }))
            .sort((a, b) => a.min - b.min);
        if (!ranges.length) ranges.push({ range: null, min: 0, max: null, models: [] });

        for (const p of products) {
            for (const v of p.variants || []) {
                if (v.isActive === false || !(Number(v.price) > 0)) continue;
                const style = v.ha_style ? String(v.ha_style).trim() : null;
                const target = [...ranges].reverse().find((r) => v.price >= r.min) ?? ranges[0];
                target.models.push({
                    product_id: p._id,
                    variant_id: v._id,
                    title: p.title,
                    brand: v.brand || p.brand || null,
                    ha_style: style,
                    technology_level: v.technology_level || null,
                    noiseCancellation: v.noiseCancellation || null,
                    rechargeable: v.rechargeable || null,
                    warranty: v.warranty || null,
                    color: v.color || null,
                    image: v.images?.[0] || null,
                    price: v.price,
                    suits: styles.length && style ? styles.includes(style.toUpperCase()) : null,
                });
            }
        }
        for (const r of ranges) r.models.sort((a, b) => a.price - b.price || String(a.title).localeCompare(String(b.title)));
        return res.json({ success: 1, message: "Hearing aids by price", data: ranges });
    } catch (err) {
        console.error("priceList error:", err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: [] });
    }
};

// Get Product by ID
exports.getProductById = async (req, res) => {
    try {
        const product = await Product.findById(req.params.id).populate("category");
        if (!product) return res.status(404).json({ message: "Product not found" });
        res.status(200).json({ data: product, success: 1, message: "List of prodct" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

exports.updateProduct = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ success: 0, message: "Invalid id", data: null });
        const updateData = productFields(req.body);
        const errors = validateProduct(updateData);
        if (errors.length > 0) return res.status(400).json({ success: 0, message: errors[0].message, data: null, errors });

        const existingProduct = await Product.findById(req.params.id);
        if (!existingProduct) return res.status(404).json({ success: 0, message: "Product not found", data: null });

        const uploads = filesByVariant(req.files);
        updateData.variants = updateData.variants.map((variant, idx) => {
            // keep the images the admin left on the variant (sent back as `images`), else the old ones, then add new uploads
            const existing = (variant._id && existingProduct.variants.id(variant._id)) || existingProduct.variants[idx];
            const kept = Array.isArray(variant.images) ? variant.images.filter((img) => (existing?.images || []).includes(img)) : (existing?.images || []);
            return { ...variant, images: [...kept, ...(uploads[idx] || [])] };
        });
        if (updateData.title && updateData.title !== existingProduct.title) {
            updateData.slug = await generateUniqueSlug(updateData.title);
        }

        const updated = await Product.findByIdAndUpdate(req.params.id, { $set: updateData }, { new: true });
        return res.status(200).json({ success: 1, data: updated, message: "Product updated successfully" });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
};


// Delete Product
exports.deleteProduct = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ success: 0, message: "Invalid id", data: null });
        const deleted = await Product.findByIdAndDelete(req.params.id);
        if (!deleted) return res.status(404).json({ success: 0, message: "Product not found", data: null });
        return res.status(200).json({ success: 1, message: "Product deleted successfully", data: null });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: 0, message: "Internal server error", data: null });
    }
};

exports.activeHandle = async (req, res) => {
    try {
        const { product_id, variant_id, isActive } = req.body;

        if (!product_id) {
            return res.status(400).json({ message: "Product ID is required" });
        }

        if (variant_id) {
            // ✅ Toggle a specific variant
            const product = await Product.findOneAndUpdate(
                { _id: product_id, "variants._id": variant_id },
                { $set: { "variants.$.isActive": isActive } },
                { new: true }
            );

            if (!product) {
                return res.status(404).json({ message: "Variant not found" });
            }

            return res.json({
                success: 1,
                message: `Variant ${isActive ? "activated" : "deactivated"} successfully`,
                data: product,
                product
            });

        } else {
            // ✅ Toggle whole product
            const product = await Product.findByIdAndUpdate(
                product_id,
                { $set: { isActive } },
                { new: true }
            );

            if (!product) {
                return res.status(404).json({ message: "Product not found" });
            }

            return res.json({
                success: 1,
                message: `Product ${isActive ? "activated" : "deactivated"} successfully`,
                data: product,
                product
            });
        }

    } catch (error) {
        console.error(error);
        res.status(500).json({ success: 0, message: "Server error", data: null });
    }
};