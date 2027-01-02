/**
 * Phonak price and reference guide, effective 1 June 2026. Prices (MRP) in rupees.
 * The fitting ranges are read from the charts of the guide (the part that holds for all pitches), to the lower 10 dB.
 */
const levels = (names = ["90", "70", "50", "30"]) => names.map((level) => ({
    level, channels: { 90: 20, 70: 20, 50: 16, 30: 12 }[level], warranty: level > 60 ? "3 years" : "2 years",
}));
const LI = { battery: "Lithium-ion", rechargeable: true };
const cell = (size) => ({ ...(size ? { battery: `Size ${size}` } : {}), rechargeable: false });
const packs = (one, pair, charger = "charger", code = "") => [{ text: `1 hearing aid + ${charger}`, code: `1C${code}`, prices: one }, { text: `2 hearing aids + ${charger}`, code: `KIT${code}`, prices: pair }];
const RIC = ["Receiver", "S, M, P or UP; the fitting range depends on the receiver your clinic fits", "Sound"];
const ITC = ["Receiver", "M, P, SP or UP; the fitting range depends on the receiver your clinic fits", "Sound"];
const CIC = ["Receiver", "M, P or SP; the fitting range depends on the receiver your clinic fits", "Sound"];
const NW = ["Wireless", "No", "Connectivity"];
const ROGER = ["Accessories", "Works with Roger and Phonak wireless accessories", "Connectivity"];

const infinio = (o) => ({ series: "Infinio", levels: levels(), ...o });
const lumity = (o) => ({ series: "Lumity", levels: levels(), ...o, specs: [...(o.specs || []), ["App", "myPhonak", "Connectivity"], ROGER] });
const paradise = (o) => ({ series: "Paradise", levels: levels(), single: [280000, 180000, 105000, 55000], ...o });
const terra = { warranty: "2 years" };
const bte = (price) => [
    { code: "BTE-M", name: "BTE M", style: "BTE", range: [0, 70], price },
    { code: "BTE-SP", name: "BTE SP", style: "BTE", range: [50, 110], price },
    { code: "BTE-UP", name: "BTE UP", style: "BTE", range: [60, 120], price },
];

module.exports = {
    brand: "Phonak",
    code: "PHK",
    source: "Phonak price guide, 1 June 2026",
    approval: "Sonova does not allow its products to be shown or sold on an online platform without its written approval (page 24 of the price guide)",
    aids: [
        infinio({ code: "SPHERE-I", title: "Audeo Sphere Infinio", styles: ["RIC"], range: [0, 100], ...LI, levels: levels(["90", "70"]).map(({ level }) => ({ level, warranty: "4 years" })), packs: packs([455500, 313000], [875000, 590000], "ChargerGo"), specs: [["Speech in noise", "Spheric Speech Clarity 2.0, full strength in level 90, medium in level 70", "Sound"], RIC] }),
        infinio({ code: "AUDEO-IR", title: "Audeo R Infinio", styles: ["RIC"], range: [0, 100], ...LI, packs: [...packs([347000, 234000, 140000, 89000], [670000, 444000, 256000, 154000]), ...packs([356000, 243000, 149000, 98000], [676000, 450000, 262000, 160000], "ChargerGo", "GO")], specs: [RIC, ["ChargerGo", "Charger with its own battery, for charging on the go", "Power"]] }),
        infinio({ code: "VIRTO-IR", title: "Virto I-R", styles: ["ITC"], range: [0, 90], ...LI, packs: packs([327000, 222000, 132500, 84000], [630000, 420000, 241000, 144000]), specs: [ITC] }),
        infinio({ code: "VIRTO-I10", title: "Virto I-10 NW O", styles: ["CIC"], range: [0, 80], ...cell(10), single: [300000, 200000, 110000, 60000], specs: [CIC, NW] }),
        lumity({ code: "AUDEO-LR", title: "Audeo L-R", styles: ["RIC"], range: [0, 100], ...LI, packs: packs([325000, 220000, 130000, 79000], [630000, 420000, 240000, 138000]), specs: [RIC] }),
        lumity({ code: "NAIDA-LPR", title: "Naida L-PR", styles: ["BTE"], range: [10, 80], ...LI, packs: packs([323000, 218000, 128000, 77000], [630000, 420000, 240000, 138000]) }),
        lumity({ code: "NAIDA-LSP", title: "Naida L-SP", styles: ["BTE"], range: [50, 110], ...cell(), single: [300000, 195000, 113000, 63000] }),
        lumity({ code: "NAIDA-LUP", title: "Naida L-UP", styles: ["BTE"], range: [60, 120], ...cell(), single: [300000, 195000, 113000, 63000] }),
        paradise({ code: "VIRTO-P312", title: "Virto P-312", styles: ["ITC"], range: [0, 90], ...cell(312), specs: [ITC] }),
        paradise({ code: "VIRTO-P312NW", title: "Virto P-312 NW O", styles: ["CIC"], range: [0, 80], ...cell(312), specs: [CIC, NW] }),
        paradise({ code: "VIRTO-P10NW", title: "Virto P-10 NW O", styles: ["CIC"], range: [0, 80], ...cell(10), specs: [CIC, NW] }),
        { series: "Terra", code: "TERRAPLUS-R", title: "Terra+ RIC R", styles: ["RIC"], range: [0, 100], ...LI, levels: [{ level: "Terra+", channels: 10, warranty: "2 years" }], packs: packs([62000], [104000]), specs: [RIC, ["App", "myPhonak", "Connectivity"]] },
        { series: "Terra", code: "TERRAPLUS", title: "Terra+", ...cell(), ...terra, channels: 10, models: [{ code: "RIC", name: "RIC 312", style: "RIC", range: [0, 100], price: 42000, battery: "Size 312" }, ...bte(42000)], specs: [["App", "myPhonak", "Connectivity"]] },
        { series: "Terra", code: "TERRA", title: "Terra", ...cell(), ...terra, channels: 8, models: [{ code: "RIC", name: "RIC 312", style: "RIC", range: [0, 100], price: 33000, battery: "Size 312" }, ...bte(33000)] },
    ],
    items: [
        { code: "CROSTX", type: "CROS system", title: "CROS transmitters", text: "Sends the sound from the ear that cannot be helped with a hearing aid to the better ear. Choose the one that matches your hearing aid.", options: [["IR", "CROS I-R (Audeo R Infinio)", 58000], ["LR", "CROS L-R (Audeo L-R, Naida L-PR)", 55000]] },
        { code: "CHG", type: "Charger", title: "Chargers", warranty: "1 year", text: "Choose the charger that matches your hearing aid. ChargerGo has its own battery for charging on the go.", options: [["GO-SPHERE", "ChargerGo Sphere Infinio", 18000], ["GO-RIC", "ChargerGo RIC Infinio (Audeo I-R)", 18000], ["RIC", "Charger RIC Infinio (Audeo I-R, CROS I-R)", 12000], ["VIRTO", "Charger Virto I (Virto I-R)", 12000], ["EASE", "Charger Ease (Audeo L-R, Terra+ R, CROS L-R)", 10000], ["COMBI", "Charger Combi BTE 2 (Naida L-PR)", 8000]] },
        { code: "ROGER", type: "Accessory", title: "Roger microphones", text: "Wireless microphones for conversations in noise and over distance. Work with any number of receivers.", options: [["ON3", "Roger On 3", 125000], ["SELECT3", "Roger Select 3", 105000]] },
        { code: "ROGERRX", type: "Accessory", title: "Roger receivers", text: "Connect hearing aids to Roger microphones.", options: [["NECKLOOP", "NeckLoop 03, for any hearing aid with telecoil", 36000], ["X", "Roger X 03, for hearing aids and cochlear implant processors", 19000]], specs: [["Colour", "Champagne", "Design"]] },
        { code: "PARTNERMIC", type: "Accessory", title: "PartnerMic", text: "Light wireless microphone that the other person wears.", options: [["1", "PartnerMic", 22000]] },
        { code: "TV", type: "Accessory", title: "TV Connector", text: "Streams the TV sound to the hearing aids.", options: [["1", "TV Connector", 17500]] },
        { code: "REMOTE", type: "Accessory", title: "Remote Control", text: "Small remote control for the hearing aids.", options: [["1", "Remote Control", 12000]] },
        { code: "BAT", type: "Care and batteries", title: "Power One batteries, pack of 6", text: "Mercury-free zinc-air batteries. Check the size on your old battery.", options: [["10", "Size 10", 240], ["312", "Size 312", 240], ["13", "Size 13", 240], ["675", "Size 675", 240]] },
    ],
};
