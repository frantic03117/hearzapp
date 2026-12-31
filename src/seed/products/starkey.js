/**
 * Starkey "Omega AI" price list, effective 16 April 2026. Prices in rupees per unit, all taxes included.
 * Prices are listed in the order of `levels`; null = that level does not exist in this style.
 */
const OMEGA = [
    { level: "24", channels: 24, warranty: "3 years" },
    { level: "20", channels: 20, warranty: "3 years" },
    { level: "16", channels: 16, warranty: "3 years" },
];
const G_SERIES = [
    { level: "24", channels: 24, warranty: "3 years" },
    { level: "20", channels: 20, warranty: "3 years" },
    { level: "16", channels: 16, warranty: "3 years" },
    { level: "12", channels: 12, warranty: "2 years" },
    { level: "10", channels: 10, warranty: "2 years" },
];

const NOTE = ["Warranty terms", "Starkey does not cover hearing aids that are bought through a website or online portal", "Warranty"];
const FREE_CHARGER = ["Charger", "StarLink Premium Charger 2.0, free when you buy a pair", "Power"];
const FREE_CUSTOM_CHARGER = ["Charger", "StarLink Premium Custom Charger 2.0, free when you buy a pair", "Power"];
const OMEGA_SPECS = [
    ["Processor", "G3 Gen AI Neuro Processor", "Sound"],
    ["Bluetooth", "Bluetooth LE Audio with Auracast", "Connectivity"],
    ["App", "My Starkey", "Connectivity"],
    ["Listening programs", "Up to 4", "Sound"],
    ["Health and safety", "Activity tracking, fall alert, balance assessment, reminders", "Features"],
];
const G_SPECS = [
    ["Processor", "S1 Neuro Processor", "Sound"],
    ["Streaming", "Direct from selected iOS and Android phones", "Connectivity"],
    ["App", "My Starkey", "Connectivity"],
];
const omega = (o) => ({
    series: "Omega AI", levels: OMEGA, range: [0, 110], connectivity: "Bluetooth", ...o,
    specs: [...OMEGA_SPECS, ...(o.specs || []), NOTE],
});
const g = (o) => ({
    series: "G Series AI", levels: G_SERIES, range: [0, 110], connectivity: "Bluetooth", water: "IP68", ...o,
    specs: [...G_SPECS, ...(o.specs || []), NOTE],
});
const LI = { battery: "Lithium-ion", rechargeable: true };
const WATERPROOF = "Waterproof up to 1 m";

module.exports = {
    brand: "Starkey",
    code: "STK",
    source: "Starkey Omega AI price list, 16 April 2026",
    aids: [
        omega({ code: "OMG-RICRT", title: "Omega AI RIC RT", styles: ["RIC"], single: [410000, 290000, 190000], ...LI, water: WATERPROOF, specs: [["Telecoil", "Yes", "Connectivity"], ["CROS", "Works with the CROS transmitter", "Connectivity"], FREE_CHARGER] }),
        omega({ code: "OMG-MRICR", title: "Omega AI mRIC R", styles: ["RIC"], single: [400000, 280000, 180000], ...LI, water: WATERPROOF, specs: [FREE_CHARGER] }),
        omega({ code: "OMG-RIC312", title: "Omega AI RIC 312", styles: ["RIC"], single: [390000, 270000, 170000], battery: "Size 312", rechargeable: false, specs: [["CROS", "Works with the CROS transmitter", "Connectivity"]] }),
        omega({ code: "OMG-ITCR", title: "Omega AI ITC R", styles: ["ITC"], single: [425000, 300000, 200000], ...LI, water: WATERPROOF, specs: [FREE_CUSTOM_CHARGER] }),
        omega({ code: "OMG-ITER", title: "Omega AI ITE R", styles: ["ITE"], single: [425000, 300000, 200000], ...LI, water: WATERPROOF, specs: [["Telecoil", "Optional", "Connectivity"], FREE_CUSTOM_CHARGER] }),
        omega({ code: "OMG-CIC", title: "Omega AI CIC (Wireless)", styles: ["CIC"], single: [400000, 280000, 180000], rechargeable: false }),
        g({ code: "G-RICR", title: "G Series AI RIC R", styles: ["RIC"], single: [null, null, 130000, 80000, 50000], ...LI, specs: [["Water protection", "Up to 1 m", "Protection"], FREE_CHARGER] }),
        g({ code: "G-RIC312", title: "G Series AI RIC 312", styles: ["RIC"], single: [null, null, 120000, 70000, 35000], battery: "Size 312", rechargeable: false }),
        g({ code: "G-PBTE13", title: "G Series AI Power BTE 13", styles: ["BTE"], single: [340000, 220000, 120000, 70000, 35000], battery: "Size 13", rechargeable: false, specs: [["Telecoil", "Yes", "Connectivity"]] }),
        g({ code: "G-UPBTE13", title: "G Series AI Ultra Power BTE 13", styles: ["BTE"], single: [340000, 220000, 120000, 70000, 40000], range: [0, 120], battery: "Size 13", rechargeable: false, specs: [["Telecoil", "Yes", "Connectivity"]] }),
    ],
    items: [
        { code: "CHG", type: "Charger", title: "StarLink Premium chargers", warranty: "1 year", text: "Portable charging case with its own battery. About 3 hours of use after 10 minutes of charging.", options: [["PREM2", "Premium Charger 2.0 (RIC)", 20000], ["CUST2", "Premium Custom Charger 2.0 (ITC, ITE)", 20000]], specs: [["Works with", "Rechargeable Omega AI and G Series AI models", "Compatibility"]] },
        { code: "CROS", type: "CROS system", title: "CROS Transmitter", warranty: "1 year", text: "Sends the sound from the ear that cannot be helped with a hearing aid to the better ear.", options: [["TX", "CROS Transmitter", 25000]], specs: [["Works with", "Omega AI RIC RT and RIC 312", "Compatibility"]] },
        { code: "TABLEMIC", type: "Accessory", title: "StarLink Table Microphone", warranty: "1 year", text: "Eight microphones for conversations in a group. Streams the speaker's voice to the hearing aids.", options: [["EDGE", "Edge, for Omega AI", 32000], ["STD", "For G Series AI", 30000]] },
        { code: "REMOTEMIC", type: "Accessory", title: "StarLink Remote Microphone", warranty: "1 year", text: "Small microphone for one-to-one conversations in noise.", options: [["EDGE", "Edge, for Omega AI", 16000], ["PLUS", "Remote Mic +, for G Series AI", 14000]] },
        { code: "TV", type: "Accessory", title: "StarLink TV Streamer", warranty: "1 year", text: "Streams the TV sound to the hearing aids.", options: [["EDGE", "Edge, for Omega AI", 16000], ["STD", "For G Series AI", 14000]] },
        { code: "REMOTE", type: "Accessory", title: "StarLink Remote Control 2.0", warranty: "1 year", text: "Changes the volume and the program, and mutes the hearing aids.", options: [["20", "Remote Control 2.0", 10000]] },
        { code: "SNAPFIT", type: "Accessory", title: "SnapFit Receiver 2.0", text: "Replacement receiver. Your clinic chooses the right strength and length.", options: [["20", "SnapFit Receiver 2.0", 7000]], specs: [["Works with", "Omega AI and G Series AI", "Compatibility"], ["Strengths", "40, 50 and 60 dB; 70 dB in a custom mould", "Sound"]] },
        { code: "MOLD", type: "Accessory", title: "Custom ear mould", text: "Made from an impression of your ear, so a clinic visit is needed.", options: [["SOFT", "Soft (silicone)", 1000], ["HARD", "Hard (acrylic)", 1000]] },
        { code: "CARE", type: "Care and batteries", title: "Hearing aid care", text: "Keeps moisture and wax out of the hearing aids.", options: [["DEHUM", "Dehumidifier", 700], ["WAX", "Wax guards, 8 sticks", 700], ["MIC", "Microphone covers, 4 sticks (custom models)", 700]] },
        { code: "PLUGS", type: "Accessory", title: "Custom hearing protection", text: "Earplugs made for your ear. A clinic takes the impression.", options: [["MUSIC", "Musician ear plugs", 5000], ["HF", "High frequency noise filters", 5000], ["SOLID", "Solid earplugs", 1500], ["SWIM", "Floating swimming earplugs", 3000], ["SLEEP", "Sleeping earplugs", 1500]] },
    ],
};
