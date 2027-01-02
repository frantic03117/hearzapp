/** What Beltone and ReSound have in common: both are made by GN Hearing and use the same table layout. */
const W = { four: "4 years (2 standard + 2 promotional)", three: "3 years (2 standard + 1 promotional)", two: "2 years" };
/** Premium families: names of the four levels, best first */
const premium = (names) => [[17, W.four], [14, W.four], [12, W.three], [12, W.two]].map(([channels, warranty], i) => ({ level: names[i], channels, warranty }));
/** Basic families: [level, channels, streams from the phone?] */
const basic = (list) => list.map(([level, channels, streams = true]) => ({ level, channels, warranty: W.two, connectivity: streams ? undefined : null }));

const ONE = "1 hearing aid + charger";
const PAIR = "2 hearing aids + charger";
const CROS = "1 hearing aid + CROS transmitter + charger";
/** Rechargeable models are only sold with a charger */
const kits = (one, pair) => [{ text: ONE, code: "1C", prices: one }, { text: PAIR, code: "KIT", prices: pair }];
const cros = (prices) => [{ text: CROS, prices }];

const LI = { battery: "Lithium-ion", rechargeable: true };
const cell = (size) => ({ battery: `Size ${size}`, rechargeable: false });
const receivers = (text) => ["Receiver", `${text}; the clinic chooses the strength`, "Sound"];
const SPEC = {
    LE: ["Streaming", "Bluetooth LE Audio and Auracast, Made for iPhone, Android (ASHA)", "Connectivity"],
    PHONE: ["Streaming", "Made for iPhone, Android (ASHA)", "Connectivity"],
    PHONE_34: ["Streaming", "Made for iPhone and Android (ASHA), only in levels 4 and 3", "Connectivity"],
    NO_WIRELESS: ["Wireless", "No", "Connectivity"],
    CHARGERS: ["Charger", "Premium Charger with a pair, Standard Charger with one hearing aid", "Power"],
    CUSTOM: ["Charger", "Custom Charger", "Power"],
    DESKTOP: ["Charger", "Desktop Charger", "Power"],
    PREMIUM_DESKTOP: ["Charger", "Level 4 pair: Premium Charger; all others: Desktop Charger", "Power"],
    CROS: ["For", "One ear that cannot be helped with a hearing aid", "Use"],
    CROS_WARRANTY: ["CROS warranty", "1 year", "Warranty"],
    CROS_FIT: ["CROS receivers", "LP, MP and HP only", "Compatibility"],
};
const colours = (text) => ["Colours", text, "Design"];

module.exports = { W, premium, basic, kits, cros, LI, cell, receivers, SPEC, colours };
