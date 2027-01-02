/** Beltone price list, effective 15 June 2026. Prices (MRP) in rupees; accessory prices include GST. */
const { W, premium, basic, kits, cros, LI, cell, receivers, SPEC, colours } = require("./gn");

const P = premium(["17", "9", "6", "4"]);
const FOUR = [{ level: "4", channels: 12, warranty: W.two }];
const COMMENCE = basic([["4", 12], ["3", 12], ["2", 10]]);
const BT = { connectivity: "Bluetooth", water: "IP68" };
const REMOTE = ["Remote fitting", "Beltone Remote Care Live", "Connectivity"];
const GOLD = colours("Gold, warm gray, deep black");
const SKIN = colours("Face plate: beige, deep black, medium brown, dark brown");
const IIC = colours("Face plate: beige, deep black");
const BLONDE = colours("Medium blonde, black");
const MM = receivers("MM (microphone in the ear), LP, MP, HP or UP");
const LP = receivers("LP, MP, HP or UP");
const wired = (o) => ({ water: "IP68", ...o, specs: [SPEC.NO_WIRELESS, ...o.specs] });
const wireless = (o) => ({ ...BT, ...o, specs: [...o.specs, REMOTE] });

module.exports = {
    brand: "Beltone",
    code: "BEL",
    source: "Beltone price list, 15 June 2026",
    aids: [
        // ---- Envision
        wireless({ series: "Envision", code: "ENV-MRIE", title: "Envision MicroRIE", styles: ["RIC"], range: [20, 110], ...LI, levels: P, packs: kits([455490, 264490, 155490, 97490], [889990, 507990, 289990, 173990]), specs: [SPEC.LE, SPEC.CHARGERS, MM, GOLD] }),
        wireless({ series: "Envision", code: "ENV-RIE", title: "Envision RIE", styles: ["RIC"], range: [20, 110], ...cell(312), levels: P, single: [414990, 230990, 143990, 89990], specs: [SPEC.LE, MM, GOLD] }),
        // ---- Serene
        wireless({ series: "Serene", code: "SER-MRIE", title: "Serene MicroRIE", styles: ["RIC"], range: [20, 110], ...LI, levels: P, packs: kits([455490, 264490, 155490, 97490], [889990, 507990, 289990, 173990]), specs: [SPEC.LE, SPEC.CHARGERS, MM, GOLD] }),
        wireless({ series: "Serene", code: "SER-RIE", title: "Serene RIE", styles: ["RIC"], range: [20, 110], ...cell(312), levels: P, single: [414990, 230990, 143990, 89990], specs: [SPEC.LE, MM, GOLD] }),
        wireless({ series: "Serene", code: "SER-ITCR", title: "Serene Rechargeable ITC", styles: ["ITC"], form: "Earbud", range: [20, 110], ...LI, levels: P, packs: kits([455490, 264490, 155490, 98990], [889990, 507990, 289990, 176990]), specs: [SPEC.LE, SPEC.CUSTOM, LP, colours("Beige, anthracite")] }),
        wireless({ series: "Serene", code: "SER-ITC", title: "Serene ITC", styles: ["ITC"], range: [20, 110], ...cell(312), levels: P, single: [414990, 230990, 130990, 78990], specs: [SPEC.LE, LP, colours("Face plate: beige, anthracite, medium brown, dark brown")] }),
        wired({ series: "Serene", code: "SER-CIC", title: "Serene CIC", styles: ["CIC"], range: [20, 105], ...cell(10), levels: P, single: [414990, 230990, 130990, 78990], specs: [receivers("LP, MP or HP"), SKIN] }),
        wired({ series: "Serene", code: "SER-IIC", title: "Serene IIC", styles: ["IIC"], range: [20, 100], ...cell(10), levels: P, single: [414990, 230990, 130990, 78990], specs: [receivers("LP or MP"), IIC] }),
        wireless({ series: "Serene", code: "SER-HPBTE", title: "Serene High Power BTE", styles: ["BTE"], range: [30, 110], ...LI, levels: P, packs: kits([453490, 262490, 155490, 88490], [889990, 507990, 289990, 159990]), specs: [SPEC.LE, SPEC.DESKTOP, ["Hook", "Plastic or metal", "Design"], GOLD] }),
        wireless({ series: "Serene", code: "SER-NPBTE", title: "Serene Normal Power BTE", styles: ["BTE"], range: [20, 100], ...LI, levels: P, packs: kits([453490, 262490, 155490, 88490], [889990, 507990, 289990, 159990]), specs: [SPEC.LE, SPEC.DESKTOP, ["Hook", "Classic hook or thin tube", "Design"], GOLD] }),
        // ---- Boost. The list prints 30-110 for Boost MAX S next to receivers that belong to another model;
        //      60-120 is the range of the other Beltone super power models and of the same aid from ReSound (Enzo IA).
        wireless({ series: "Boost", code: "BOOST-MAXS", title: "Boost MAX S Super Power BTE", styles: ["BTE"], range: [60, 120], ...LI, levels: [...P, { level: "3", channels: 12, warranty: W.two }], packs: kits([453490, 262490, 155490, 88490, 75990], [889990, 507990, 289990, 159990, 134990]), specs: [SPEC.PHONE, SPEC.DESKTOP, GOLD] }),
        wireless({ series: "Boost", code: "BOOST-ULTRA", title: "Boost Ultra Super Power BTE", styles: ["BTE"], range: [60, 120], ...cell(675), levels: [["17", 17], ["9", 14], ["6", 12]].map(([level, channels]) => ({ level, channels, warranty: W.two })), single: [349990, 157990, 71990], specs: [SPEC.PHONE, BLONDE] }),
        wireless({ series: "Boost", code: "BOOST-SP", title: "Boost SP Super Power BTE", styles: ["BTE"], range: [60, 120], ...cell(675), levels: [["4", 17], ["3", 14], ["2", 12]].map(([level, channels]) => ({ level, channels, warranty: W.two })), single: [51990, 41990, 29990], specs: [SPEC.PHONE, BLONDE] }),
        // ---- Achieve
        wireless({ series: "Achieve", code: "ACH-MRIE", title: "Achieve MiniRIE", styles: ["RIC"], range: [20, 110], ...LI, levels: FOUR, packs: kits([75990], [134990]), specs: [SPEC.LE, SPEC.CHARGERS, MM, GOLD] }),
        wireless({ series: "Achieve", code: "ACH-ITCR", title: "Achieve Rechargeable ITC", styles: ["ITC"], form: "Earbud", range: [20, 110], ...LI, levels: FOUR, packs: kits([76990], [132990]), specs: [SPEC.LE, SPEC.CUSTOM, LP] }),
        wired({ series: "Achieve", code: "ACH-CIC", title: "Achieve CIC", styles: ["CIC"], range: [20, 105], ...cell(10), levels: FOUR, single: [54990], specs: [receivers("LP, MP or HP"), SKIN] }),
        wired({ series: "Achieve", code: "ACH-IIC", title: "Achieve IIC", styles: ["IIC"], range: [20, 100], ...cell(10), levels: FOUR, single: [54990], specs: [receivers("LP or MP"), IIC] }),
        wireless({ series: "Achieve", code: "ACH-HPBTE", title: "Achieve High Power BTE", styles: ["BTE"], range: [30, 110], ...LI, levels: FOUR, packs: kits([74990], [132990]), specs: [SPEC.LE, SPEC.DESKTOP] }),
        wireless({ series: "Achieve", code: "ACH-NPBTE", title: "Achieve Normal Power BTE", styles: ["BTE"], range: [20, 100], ...LI, levels: FOUR, packs: kits([74990], [132990]), specs: [SPEC.LE, SPEC.DESKTOP, ["Hook", "Classic hook or thin tube", "Design"]] }),
        // ---- Commence
        wireless({ series: "Commence", code: "COM-MRIE", title: "Commence MiniRIE", styles: ["RIC"], range: [20, 110], ...LI, levels: COMMENCE, packs: kits([75990, 65990, 55990], [134990, 114990, 94990]), specs: [SPEC.LE, SPEC.PREMIUM_DESKTOP, LP, colours("Deep black, sand")] }),
        wireless({ series: "Commence", code: "COM-RIE", title: "Commence RIE", styles: ["RIC"], range: [20, 110], battery: "Size 13 or 312", rechargeable: false, levels: COMMENCE, single: [59990, 43990, 30490], specs: [SPEC.LE, LP, BLONDE] }),
        wireless({ series: "Commence", code: "COM-ITC", title: "Commence ITC", styles: ["ITC"], range: [20, 110], ...cell(13), levels: COMMENCE, single: [54990, 39990, 29990], specs: [SPEC.LE, LP, colours("Face plate: beige, anthracite, medium brown, dark brown")] }),
        // the list prints battery "11A" for these two; that size does not exist, its battery page has 10A
        wired({ series: "Commence", code: "COM-CIC", title: "Commence CIC", styles: ["CIC"], range: [20, 105], rechargeable: false, levels: COMMENCE, single: [54990, 38990, 27990], specs: [receivers("LP, MP or HP"), SKIN] }),
        wired({ series: "Commence", code: "COM-IIC", title: "Commence IIC", styles: ["IIC"], range: [20, 105], rechargeable: false, levels: COMMENCE, single: [54990, 38990, 27990], specs: [receivers("LP or MP"), IIC] }),
        // ---- Rely
        wireless({ series: "Rely", code: "RELY-RIER", title: "Rely Rechargeable RIE", styles: ["RIC"], range: [20, 110], ...LI, levels: basic([["4", 12], ["3", 8]]), packs: kits([65990, 55990], [114990, 94990]), specs: [SPEC.PHONE, SPEC.PREMIUM_DESKTOP, ["Model", "463 and 363", "General"], LP, BLONDE] }),
        wireless({ series: "Rely", code: "RELY-RIE", title: "Rely RIE", styles: ["RIC"], range: [20, 110], battery: "Size 13 or 312", rechargeable: false, levels: basic([["4", 12], ["3", 8], ["2", 6, false]]), single: [43990, 30490, 24990], specs: [SPEC.PHONE_34, ["Model", "463 / 464, 363 / 364 and 263 / 264 at the same price; they differ in battery size", "General"], LP, BLONDE] }),
        wireless({ series: "Rely", code: "RELY-SP", title: "Rely Super Power BTE", styles: ["BTE"], range: [60, 120], ...cell(675), levels: basic([["4", 12], ["3", 8], ["2", 6, false]]), single: [51990, 41990, 29990], specs: [SPEC.PHONE_34, ["Model", "495, 395 and 295", "General"], BLONDE] }),
        wireless({ series: "Rely", code: "RELY-HP", title: "Rely High Power BTE", styles: ["BTE"], range: [30, 110], ...cell(13), levels: basic([["4", 12], ["3", 8], ["2", 6, false], ["1", 4, false]]), single: [41990, 32990, 28490, 21990], specs: [SPEC.PHONE_34, ["Model", "486, 386, 286 and 186", "General"], BLONDE] }),
        wireless({ series: "Rely", code: "RELY-NP", title: "Rely Normal Power BTE", styles: ["BTE"], range: [20, 100], ...cell(13), levels: basic([["4", 12], ["3", 8], ["2", 6, false], ["1", 4, false]]), single: [41990, 32990, 28490, 21990], specs: [SPEC.PHONE_34, ["Model", "476, 376, 276 and 176", "General"], BLONDE] }),
        wireless({ series: "Rely", code: "RELY-ITC", title: "Rely ITC", styles: ["ITC"], range: [20, 110], ...cell(312), levels: basic([["4", 12], ["3", 8], ["2", 6, false]]), single: [54990, 39990, 29990], specs: [SPEC.PHONE_34, receivers("MP, HP or UP"), SKIN] }),
        wired({ series: "Rely", code: "RELY-CIC", title: "Rely CIC", styles: ["CIC"], range: [20, 105], ...cell(10), levels: basic([["4", 12], ["3", 8]]), single: [38990, 27990], specs: [receivers("LP, MP or HP"), SKIN] }),
        wired({ series: "Rely", code: "RELY-IIC", title: "Rely IIC", styles: ["IIC"], range: [20, 100], ...cell(10), levels: basic([["4", 12], ["3", 8]]), single: [38990, 27990], specs: [receivers("LP or MP"), IIC] }),
        // ---- CROS kits
        wireless({ series: "Envision", code: "CROS-ENV", type: "CROS system", title: "Envision CROS MicroRIE kit", styles: ["RIC"], range: [20, 110], ...LI, levels: P, packs: cros([499990, 308990, 199990, 141990]), specs: [SPEC.LE, SPEC.CROS, SPEC.CROS_WARRANTY, SPEC.CROS_FIT, GOLD] }),
        wireless({ series: "Serene", code: "CROS-SER", type: "CROS system", title: "Serene CROS MicroRIE kit", styles: ["RIC"], range: [20, 110], ...LI, levels: P, packs: cros([499990, 308990, 199990, 141990]), specs: [SPEC.LE, SPEC.CROS, SPEC.CROS_WARRANTY, SPEC.CROS_FIT, GOLD] }),
    ],
    items: [
        { code: "CROSTX", type: "CROS system", title: "CROS transmitters", warranty: "1 year", text: "Sends the sound from the ear that cannot be helped with a hearing aid to the better ear. Choose the one that matches your hearing aid.", options: [["ENV", "Envision CROS Transmitter MicroRIE", 54990], ["SER", "Serene CROS Transmitter MicroRIE", 54990], ["SER-NP", "Serene CROS Transmitter NP BTE + Desktop Charger", 63490]] },
        { code: "CHG", type: "Charger", title: "Chargers", warranty: "1 year", text: "Choose the charger that matches your hearing aid.", options: [["PREM", "RIE Premium Charger (Envision, Commence, Serene, Achieve, Rely)", 15500], ["STD", "RIE Standard Charger (Envision, Serene, Achieve)", 10500], ["CUSTOM", "Custom Charger (Serene and Achieve ITC)", 10500], ["DESK", "Desktop Charger (Serene and Achieve BTE, Boost Max S, Commence and Rely RIE)", 8500]] },
        { code: "TV", type: "Accessory", title: "TV streamers", warranty: "1 year", text: "Streams the TV sound to the hearing aids.", options: [["PLUS", "TV-Streamer+ (Envision, Commence, Boost Max S, Serene)", 17700], ["LINK2", "TV Link 2", 17700]] },
        { code: "MIC", type: "Accessory", title: "Multi Mic", warranty: "1 year", text: "Wireless microphone that sends a speaker's voice to the hearing aids.", options: [["PLUS", "Multi Mic+ (Envision, Commence, Boost Max S, Serene)", 17700], ["STD", "Multi Mic", 17700]] },
        { code: "RCV", type: "Accessory", title: "RIE receivers", text: "Replacement receiver, also with microphone (M&RIE). Your clinic chooses strength and length.", options: [["1", "RIE receiver, length 0 to 4", 5900]] },
        { code: "FILTER", type: "Care and batteries", title: "Wax guards and microphone filters", text: "Packs of 8 pieces.", options: [["WAX", "Cerustop wax guards", 700], ["MRIE", "Microphone filters for M&RIE and rechargeable BTE", 700], ["RIE", "Microphone filters for RIE (Serene, Envision, Commence)", 700]] },
        { code: "MOLD", type: "Accessory", title: "Custom ear moulds", text: "Made from an impression of your ear, so a clinic visit is needed.", options: [["MICRO", "Micromould for RIE", 1500], ["HARD", "Hard BTE earmould", 1600], ["SOFT", "Soft BTE earmould", 1500]] },
        { code: "BAT", type: "Care and batteries", title: "Hearing aid batteries, pack of 6", text: "Zinc-air batteries. Check the size on your old battery.", options: [["10", "Size 10", 330], ["312", "Size 312", 330], ["13", "Size 13", 330], ["675", "Size 675", 330]] },
    ],
};
