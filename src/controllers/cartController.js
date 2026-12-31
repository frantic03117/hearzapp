const Cart = require('../models/Cart');
const Product = require('../models/Product');
const { productPhoto } = require('../services/products');
// Add item to cart
exports.addToCart = async (req, res) => {
    try {
        const { productId, variantId, quantity = 1, cart_status = "Cart" } = req.body;
        const userId = req.user._id;

        const findproduct = await Product.findById(productId);
        if (!findproduct) return res.status(404).json({ message: "Product not found" });
        const variant = findproduct.variants.id(variantId);
        if (!variant) return res.status(404).json({ message: "Variant not found" });
        let cartItem = await Cart.findOne({ product: productId, variant: variantId, user: userId, cart_status: cart_status });
        if (cartItem) {
            if (cart_status == "Wishlist") {
                await Cart.deleteOne({ _id: cartItem._id });
                return res.json({ success: 1, message: "Wishlist removed successfully", data: null });
            }
            cartItem.quantity += quantity;
            cartItem.is_ordered = "Pending";
            cartItem.unit_price = findproduct.variants.find(obj => obj._id == variantId)?.price ?? 100
        } else {
            cartItem = new Cart({
                product: productId,
                variant: variantId,
                quantity,
                is_ordered: "Pending",
                unit_price: findproduct.variants.find(obj => obj._id == variantId)?.price ?? 100,
                cart_status: req.body.cart_status ?? "Cart",
                user: userId
            });
        }
        await cartItem.save();
        res.status(200).json({ data: cartItem, success: 1, message: "Add to cart successfully" });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

exports.getCartItems = async (req, res) => {
    try {
        // filters can come as query string (GET) or, for older app builds, in the body
        const src = { ...(req.body || {}), ...req.query };
        const { cart_status, user, is_ordered } = src;
        const page = Math.max(parseInt(src.page, 10) || 1, 1);
        const perPage = Math.min(Math.max(parseInt(src.perPage, 10) || 10, 1), 100);
        const fdata = {}
        if (cart_status) {
            fdata['cart_status'] = String(cart_status)
        }
        if (user && ["Admin", "SubAdmin", "Employee"].includes(req.user.role)) {
            fdata['user'] = String(user)
        }
        // everybody else only ever sees their own cart
        if (!["Admin", "SubAdmin", "Employee"].includes(req.user.role)) {
            fdata['user'] = req.user._id
        }
        if (is_ordered) {
            fdata['is_ordered'] = String(is_ordered)
        }
        const skip = (page - 1) * perPage;
        const totalDocs = await Cart.countDocuments(fdata);
        const totalPages = Math.ceil(totalDocs / perPage);
        const pagination = { page, totalDocs, totalPages, perPage };
        const cartItems = await Cart.find(fdata).sort({ createdAt: -1 }).skip(skip).limit(perPage).lean();
        const enrichedCartItems = await Promise.all(cartItems.map(async (item) => {
            const product = await Product.findById(item.product).lean();
            if (!product) return { ...item, product: null };
            const variant = product.variants.find(v => v._id.toString() === String(item.variant));
            if (!variant) return { ...item, product: { ...product, variants: [] } }; // removed from the shop
            const photo = productPhoto(product);
            if (!variant.images?.length && photo) variant.images = [photo];
            return {
                ...item,
                product: {
                    ...product,
                    variants: [variant]
                }
            };
        }));
        res.status(200).json({ data: enrichedCartItems, pagination, success: 1, message: "List of items" });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};


// Update quantity
exports.updateCartItem = async (req, res) => {
    try {
        const { id } = req.params;
        const { quantity } = req.body;
        const cartItem = await Cart.findOne({ _id: id, user: req.user._id });
        if (!cartItem) return res.status(404).json({ success: 0, message: "Cart item not found", data: null });
        if (quantity > 0) {
            if (cartItem.is_ordered != "Pending") {
                return res.json({ success: 0, message: "Please enter valid cart id" });
            }
            cartItem.quantity = quantity;
            cartItem.is_ordered = "Pending";
            await cartItem.save();
            return res.status(200).json({ data: cartItem, success: 1, message: "Cart updated" });
        } else {
            await Cart.deleteOne({ _id: cartItem._id });
            return res.status(200).json({ data: null, success: 1, message: "Cart deleted" });
        }
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Remove item from cart
exports.removeFromCart = async (req, res) => {
    try {
        // route is PUT /cart/delete/:id  (the old code read a non-existent :cartItemId, so nothing was ever deleted)
        const { id } = req.params;
        const removed = await Cart.findOneAndDelete({ _id: id, user: req.user._id });
        if (!removed) return res.status(404).json({ success: 0, message: "Cart item not found", data: null });
        res.status(200).json({ success: 1, message: "Item removed from cart", data: null });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};
