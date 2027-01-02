/** Turns the price-list files of this folder into product documents. */
const { derived } = require("../../services/products");

const STYLES = {
    RIC: "Receiver-in-canal", BTE: "Behind-the-ear", ITE: "In-the-ear", ITC: "In-the-canal", CIC: "Completely-in-canal", IIC: "Invisible-in-canal",
};
const SINGLE = "1 hearing aid";
const KIT = "2 hearing aids + charger";
/** Categories of the shop, by kind of product */
const CATEGORY = { "Hearing aid": "Hearing aids", "CROS system": "CROS systems", Charger: "Chargers", Accessory: "Accessories", "Care and batteries": "Care and batteries" };

/** The app's four technology levels follow the price groups of the lifestyle questionnaire. */
const technologyLevel = (pricePerAid) => (pricePerAid < 71000 ? "Basic" : pricePerAid < 151000 ? "Advance" : pricePerAid < 261000 ? "Premium" : "World's Best");

const spec = ([label, value, group = null]) => ({ label, value, group });
const drop = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));
const rangeText = (range) => (range ? `${range[0]} – ${range[1]} dB` : undefined);

function aidVariant(list, aid, { level, style, pack, packCode, price, range, channels, warranty, battery, connectivity, code, name }) {
    const v = {
        sku: [list.code, aid.code, code, packCode].filter(Boolean).join("-"),
        name,
        model_level: level,
        ha_style: style,
        pack,
        price,
        brand: list.brand,
        channels,
        fitting_range: rangeText(range),
        battery: battery ?? aid.battery,
        rechargeable: aid.rechargeable === undefined ? undefined : aid.rechargeable ? "Yes" : "No",
        connectivity: connectivity === undefined ? aid.connectivity : connectivity, // null = this level has none
        waterResistance: aid.water,
        warranty,
        price_list: list.source,
    };
    return drop({ ...v, ...derived(v) });
}

function aidProduct(list, aid) {
    const type = aid.type || "Hearing aid";
    const variants = [];
    if (aid.models) {
        const styles = new Set(aid.models.map((m) => m.style));
        for (const m of aid.models) {
            variants.push(aidVariant(list, aid, {
                level: m.name, style: m.style, pack: SINGLE, price: m.price, range: m.range, channels: aid.channels, warranty: aid.warranty, battery: m.battery, code: m.code,
                name: styles.size > 1 && !m.name.includes(m.style) ? `${m.name} · ${m.style}` : m.name,
            }));
        }
    } else {
        const packs = aid.packs || [{ text: aid.pack || SINGLE, prices: aid.single }, { text: KIT, code: "KIT", prices: aid.kit }].filter((p) => p.prices);
        // lowest level first: the list of the app shows the first price
        for (const i of aid.levels.map((_, n) => n).reverse()) {
            const lv = aid.levels[i];
            for (const { text: pack, code: packCode, prices } of packs) {
                if (prices[i] == null) continue;
                for (const style of aid.styles) {
                    variants.push(aidVariant(list, aid, {
                        level: lv.level, style, pack, packCode, price: prices[i], range: aid.range, channels: lv.channels, warranty: lv.warranty, connectivity: lv.connectivity,
                        code: [lv.level.toUpperCase(), aid.styles.length > 1 ? style : null].filter(Boolean).join("-"),
                        name: [/^\d/.test(lv.level) ? `Level ${lv.level}` : lv.level, aid.styles.length > 1 ? style : null, pack === SINGLE && packs.length === 1 ? null : pack].filter(Boolean).join(" · "),
                    }));
                }
            }
        }
    }
    // same level = same technology, whether bought alone or as a pair
    const best = {};
    for (const v of variants) best[v.model_level] = Math.max(best[v.model_level] ?? 0, v.price_per_aid);
    if (type === "Hearing aid") for (const v of variants) v.technology_level = technologyLevel(best[v.model_level]);

    const styles = [...new Set(variants.map((v) => v.ha_style))];
    const channels = Math.max(0, ...variants.map((v) => v.channels || 0));
    const max = Math.max(0, ...variants.map((v) => v.fitting_max || 0));
    const styleText = styles.length === 1 ? `${STYLES[styles[0]]} (${styles[0]})` : `${styles.slice(0, -1).join(", ")} and ${styles.at(-1)}`;
    const short = [
        `${styleText} ${type === "CROS system" ? "system for people who hear with one ear" : "hearing aid"}${aid.rechargeable ? ", rechargeable" : ""}.`,
        max ? `For hearing loss up to ${max} dB.` : null,
        channels ? `Up to ${channels} channels.` : null,
    ].filter(Boolean).join(" ");
    return {
        seed_key: `${list.brand}:${aid.code}`.toLowerCase(),
        title: `${list.brand} ${aid.title}`,
        brand: list.brand,
        product_type: type,
        short_description: short,
        specifications: [
            ["Series", `${list.brand} ${aid.series}`, "General"],
            aid.form ? ["Shape", aid.form, "Design"] : null,
            ...(aid.specs || []),
        ].filter(Boolean).map(spec),
        tags: [aid.series, ...styles, aid.rechargeable ? "Rechargeable" : null].filter(Boolean),
        price_list: list.source,
        variants,
    };
}

function itemProduct(list, item) {
    return {
        seed_key: `${list.brand}:${item.code}`.toLowerCase(),
        title: `${list.brand} ${item.title}`,
        brand: list.brand,
        product_type: item.type,
        short_description: item.text,
        specifications: (item.specs || []).map(spec),
        tags: [item.type],
        price_list: list.source,
        variants: item.options.map(([code, name, price]) => drop({
            sku: [list.code, item.code, code].join("-"), name, price, pieces: 1, price_per_aid: price, brand: list.brand, warranty: item.warranty, price_list: list.source,
        })),
    };
}

const LISTS = {
    starkey: require("./starkey"), signia: require("./signia"), widex: require("./widex"),
    beltone: require("./beltone"), resound: require("./resound"), phonak: require("./phonak"), unitron: require("./unitron"),
};

/** All products of the chosen brands, hearing aids first. */
function buildProducts(brands = Object.keys(LISTS)) {
    const lists = brands.map((b) => LISTS[b]);
    return [...lists.flatMap((l) => l.aids.map((a) => aidProduct(l, a))), ...lists.flatMap((l) => l.items.map((i) => itemProduct(l, i)))];
}

module.exports = { LISTS, CATEGORY, SINGLE, KIT, buildProducts, technologyLevel };
