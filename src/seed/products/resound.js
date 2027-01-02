/** ReSound price list, effective 15 June 2026. Prices (MRP) in rupees; accessory prices include GST. */
const { W, premium, basic, kits, cros, LI, cell, receivers, SPEC, colours } = require("./gn");

const P = premium(["9", "7", "5", "4"]);
const FOUR = [{ level: "4", channels: 12, warranty: W.two }];
const SAVI = basic([["4", 12], ["3", 12], ["2", 10]]);
const BT = { connectivity: "Bluetooth", water: "IP68" };
const REMOTE = ["Remote fitting", "ReSound Assist Live", "Connectivity"];
const GOLD = colours("Gold, warm grey, deep black");
const SKIN = colours("Face plate: beige, black, medium brown, dark brown");
const IIC = colours("Face plate: beige, black");
const BLONDE = colours("Medium blonde, black");
const MM = receivers("MM (microphone in the ear), LP, MP, HP or UP");
const LP = receivers("LP, MP, HP or UP");
const wired = (o) => ({ water: "IP68", ...o, specs: [SPEC.NO_WIRELESS, ...o.specs] });
const wireless = (o) => ({ ...BT, ...o, specs: [...o.specs, REMOTE] });

module.exports = {
    brand: "ReSound",
    code: "RES",
    source: "ReSound price list, 15 June 2026",
    aids: [
        // ---- Vivia
        wireless({ series: "Vivia", code: "VIV-MRIE", title: "Vivia MicroRIE", styles: ["RIC"], range: [20, 110], ...LI, levels: P, packs: kits([455495, 264495, 155495, 97495], [889995, 507995, 289995, 173995]), specs: [SPEC.LE, SPEC.CHARGERS, MM, GOLD] }),
        wireless({ series: "Vivia", code: "VIV-RIE", title: "Vivia RIE", styles: ["RIC"], range: [20, 110], ...cell(312), levels: P, single: [414995, 230995, 143995, 89995], specs: [SPEC.LE, MM, GOLD] }),
        // ---- Nexia
        wireless({ series: "Nexia", code: "NEX-MRIE", title: "Nexia MicroRIE", styles: ["RIC"], range: [20, 110], ...LI, levels: P, packs: kits([455495, 264495, 155495, 97495], [889995, 507995, 289995, 173995]), specs: [SPEC.LE, SPEC.CHARGERS, MM, GOLD] }),
        wireless({ series: "Nexia", code: "NEX-RIE", title: "Nexia RIE", styles: ["RIC"], range: [20, 110], ...cell(312), levels: P, single: [414995, 230995, 143995, 89995], specs: [SPEC.LE, ["Model", "961, 761, 561 and 461", "General"], MM, GOLD] }),
        wireless({ series: "Nexia", code: "NEX-ITCR", title: "Nexia Rechargeable ITC", styles: ["ITC"], form: "Earbud", range: [20, 110], ...LI, levels: P, packs: kits([455495, 264495, 155495, 98995], [889995, 507995, 289995, 176995]), specs: [SPEC.LE, SPEC.CUSTOM, LP, colours("Beige, anthracite")] }),
        wireless({ series: "Nexia", code: "NEX-ITC", title: "Nexia ITC", styles: ["ITC"], range: [20, 110], ...cell(312), levels: P, single: [414995, 230995, 130995, 78995], specs: [SPEC.LE, LP, SKIN] }),
        wired({ series: "Nexia", code: "NEX-CIC", title: "Nexia CIC", styles: ["CIC"], range: [20, 105], ...cell(10), levels: P, single: [414995, 230995, 130995, 78995], specs: [receivers("LP, MP or HP"), SKIN] }),
        wired({ series: "Nexia", code: "NEX-IIC", title: "Nexia IIC", styles: ["IIC"], range: [20, 100], ...cell(10), levels: P, single: [414995, 230995, 130995, 78995], specs: [receivers("LP or MP"), IIC] }),
        wireless({ series: "Nexia", code: "NEX-HPBTE", title: "Nexia High Power BTE", styles: ["BTE"], range: [30, 110], ...LI, levels: P, packs: kits([453495, 262495, 155495, 88495], [889995, 507995, 289995, 159995]), specs: [SPEC.LE, SPEC.DESKTOP, ["Hook", "Plastic or metal", "Design"], GOLD] }),
        wireless({ series: "Nexia", code: "NEX-NPBTE", title: "Nexia Normal Power BTE", styles: ["BTE"], range: [20, 100], ...LI, levels: P, packs: kits([453495, 262495, 155495, 88495], [889995, 507995, 289995, 159995]), specs: [SPEC.LE, SPEC.DESKTOP, ["Hook", "Classic hook or thin tube", "Design"], GOLD] }),
        // ---- Enzo
        wireless({ series: "Enzo", code: "ENZO-IA", title: "Enzo IA Super Power BTE", styles: ["BTE"], range: [60, 120], ...LI, levels: [...P, { level: "3", channels: 12, warranty: W.two }], packs: kits([453495, 262495, 155495, 88495, 75995], [889995, 507995, 289995, 159995, 134995]), specs: [SPEC.LE, SPEC.DESKTOP, GOLD] }),
        wireless({ series: "Enzo", code: "ENZO-Q", title: "Enzo Q Super Power BTE", styles: ["BTE"], range: [60, 120], ...cell(675), levels: [["9", 17], ["7", 14], ["5", 12]].map(([level, channels]) => ({ level, channels, warranty: W.two })), single: [349995, 157995, 71995], specs: [BLONDE] }),
        wireless({ series: "Enzo", code: "ENZO-CORE", title: "Enzo Core Super Power BTE", styles: ["BTE"], range: [60, 120], ...cell(675), levels: [["4", 17], ["3", 14], ["2", 12]].map(([level, channels]) => ({ level, channels, warranty: W.two })), single: [51995, 41995, 29995], specs: [SPEC.PHONE, BLONDE] }),
        // ---- OMNIA
        wireless({ series: "OMNIA", code: "OMN-MRIE", title: "OMNIA MiniRIE", styles: ["RIC"], range: [20, 110], ...LI, levels: FOUR, packs: kits([75995], [134995]), specs: [SPEC.LE, SPEC.CHARGERS, MM, GOLD] }),
        wireless({ series: "OMNIA", code: "OMN-ITCR", title: "OMNIA Rechargeable ITC", styles: ["ITC"], form: "Earbud", range: [20, 110], ...LI, levels: FOUR, packs: kits([76995], [132995]), specs: [SPEC.LE, SPEC.CUSTOM, LP] }),
        wired({ series: "OMNIA", code: "OMN-CIC", title: "OMNIA CIC", styles: ["CIC"], range: [20, 105], ...cell(10), levels: FOUR, single: [54995], specs: [receivers("LP, MP or HP"), SKIN] }),
        wired({ series: "OMNIA", code: "OMN-IIC", title: "OMNIA IIC", styles: ["IIC"], range: [20, 100], ...cell(10), levels: FOUR, single: [54995], specs: [receivers("LP or MP"), IIC] }),
        wireless({ series: "OMNIA", code: "OMN-HPBTE", title: "OMNIA High Power BTE", styles: ["BTE"], range: [30, 110], ...LI, levels: FOUR, packs: kits([74995], [132995]), specs: [SPEC.LE, SPEC.DESKTOP] }),
        wireless({ series: "OMNIA", code: "OMN-NPBTE", title: "OMNIA Normal Power BTE", styles: ["BTE"], range: [20, 100], ...LI, levels: FOUR, packs: kits([74995], [132995]), specs: [SPEC.LE, SPEC.DESKTOP, ["Hook", "Classic hook or thin tube", "Design"]] }),
        // ---- Savi
        wireless({ series: "Savi", code: "SAVI-MRIE", title: "Savi MiniRIE", styles: ["RIC"], range: [20, 110], ...LI, levels: SAVI, packs: kits([75995, 65995, 55995], [134995, 114995, 94995]), specs: [SPEC.LE, SPEC.PREMIUM_DESKTOP, LP, colours("Sand, deep black")] }),
        wireless({ series: "Savi", code: "SAVI-RIE", title: "Savi RIE", styles: ["RIC"], range: [20, 110], battery: "Size 13 or 312", rechargeable: false, levels: SAVI, single: [59995, 43995, 30495], specs: [SPEC.LE, LP, BLONDE] }),
        wireless({ series: "Savi", code: "SAVI-ITC", title: "Savi ITC", styles: ["ITC"], range: [20, 110], ...cell(312), levels: SAVI, single: [54995, 39995, 29995], specs: [SPEC.LE, LP, SKIN] }),
        wired({ series: "Savi", code: "SAVI-CIC", title: "Savi CIC", styles: ["CIC"], range: [20, 105], ...cell(10), levels: SAVI, single: [54995, 38995, 27995], specs: [receivers("LP, MP or HP"), SKIN] }),
        wired({ series: "Savi", code: "SAVI-IIC", title: "Savi IIC", styles: ["IIC"], range: [20, 100], ...cell(10), levels: SAVI, single: [54995, 38995, 27995], specs: [receivers("LP or MP"), IIC] }),
        // ---- Key
        wireless({ series: "Key", code: "KEY-RIER", title: "Key Rechargeable RIE", styles: ["RIC"], range: [20, 110], ...LI, levels: basic([["4", 12], ["3", 8]]), packs: kits([65995, 55995], [114995, 94995]), specs: [SPEC.PHONE, SPEC.PREMIUM_DESKTOP, ["Model", "461 and 361", "General"], LP, BLONDE] }),
        wireless({ series: "Key", code: "KEY-RIE", title: "Key RIE", styles: ["RIC"], range: [20, 110], battery: "Size 13 or 312", rechargeable: false, levels: basic([["4", 12], ["3", 8], ["2", 6, false]]), single: [43995, 30495, 24995], specs: [SPEC.PHONE_34, ["Model", "461 / 462, 361 / 362 and 261 / 262 at the same price; they differ in battery size", "General"], LP, BLONDE] }),
        wireless({ series: "Key", code: "KEY-SP", title: "Key Super Power BTE", styles: ["BTE"], range: [60, 120], ...cell(675), levels: basic([["4", 12], ["3", 8], ["2", 6, false]]), single: [51995, 41995, 29995], specs: [SPEC.PHONE_34, ["Model", "498, 398 and 298", "General"], BLONDE] }),
        wireless({ series: "Key", code: "KEY-HP", title: "Key High Power BTE", styles: ["BTE"], range: [30, 110], ...cell(13), levels: basic([["4", 12], ["3", 8], ["2", 6, false], ["1", 4, false]]), single: [41995, 32995, 28495, 21995], specs: [SPEC.PHONE_34, ["Model", "488, 388, 288 and 188", "General"], BLONDE] }),
        wireless({ series: "Key", code: "KEY-NP", title: "Key Normal Power BTE", styles: ["BTE"], range: [20, 100], ...cell(13), levels: basic([["4", 12], ["3", 8], ["2", 6, false], ["1", 4, false]]), single: [41995, 32995, 28495, 21995], specs: [SPEC.PHONE_34, ["Model", "477, 377, 277 and 177", "General"], BLONDE] }),
        wireless({ series: "Key", code: "KEY-ITC", title: "Key ITC", styles: ["ITC"], range: [20, 110], ...cell(312), levels: basic([["4", 12], ["3", 8], ["2", 6, false]]), single: [54995, 39995, 29995], specs: [SPEC.PHONE_34, receivers("MP, HP or UP"), SKIN] }),
        wired({ series: "Key", code: "KEY-CIC", title: "Key CIC", styles: ["CIC"], range: [20, 105], ...cell(10), levels: basic([["4", 12], ["3", 8]]), single: [38995, 27995], specs: [receivers("LP, MP or HP"), SKIN] }),
        wired({ series: "Key", code: "KEY-IIC", title: "Key IIC", styles: ["IIC"], range: [20, 100], ...cell(10), levels: basic([["4", 12], ["3", 8]]), single: [38995, 27995], specs: [receivers("LP or MP"), IIC] }),
        // ---- CROS kits
        wireless({ series: "Vivia", code: "CROS-VIV", type: "CROS system", title: "Vivia CROS MicroRIE kit", styles: ["RIC"], range: [20, 110], ...LI, levels: P, packs: cros([499995, 308995, 199995, 141995]), specs: [SPEC.LE, SPEC.CROS, SPEC.CROS_WARRANTY, SPEC.CROS_FIT, GOLD] }),
        wireless({ series: "Nexia", code: "CROS-NEX", type: "CROS system", title: "Nexia CROS MicroRIE kit", styles: ["RIC"], range: [20, 110], ...LI, levels: P, packs: cros([499995, 308995, 199995, 141995]), specs: [SPEC.LE, SPEC.CROS, SPEC.CROS_WARRANTY, SPEC.CROS_FIT, GOLD] }),
    ],
    items: [
        { code: "CROSTX", type: "CROS system", title: "CROS transmitters", warranty: "1 year", text: "Sends the sound from the ear that cannot be helped with a hearing aid to the better ear. Choose the one that matches your hearing aid.", options: [["VIV", "Vivia CROS Transmitter MicroRIE", 54995], ["NEX", "Nexia CROS Transmitter MicroRIE", 54995], ["NEX-NP", "Nexia CROS Transmitter NP BTE + Desktop Charger", 63495]] },
        { code: "CHG", type: "Charger", title: "Chargers", warranty: "1 year", text: "Choose the charger that matches your hearing aid.", options: [["PREM", "RIE Premium Charger (Vivia, Savi, Nexia, OMNIA, Key)", 15500], ["STD", "RIE Standard Charger (Vivia, Nexia, OMNIA)", 10500], ["CUSTOM", "Custom Charger (Nexia and OMNIA ITC)", 10500], ["DESK", "Desktop Charger (Nexia and OMNIA BTE, Enzo IA, Savi and Key RIE)", 8500]] },
        { code: "TV", type: "Accessory", title: "TV streamers", warranty: "1 year", text: "Streams the TV sound to the hearing aids.", options: [["PLUS", "TV-Streamer+ (Vivia, Savi, Nexia, Enzo IA)", 17700], ["2", "TV Streamer 2", 17700]] },
        { code: "MIC", type: "Accessory", title: "Multi Mic", warranty: "1 year", text: "Wireless microphone that sends a speaker's voice to the hearing aids.", options: [["PLUS", "Multi Mic+ (Vivia, Savi, Nexia, Enzo IA)", 17700], ["STD", "Multi Mic", 17700]] },
        { code: "RCV", type: "Accessory", title: "RIE receivers", text: "Replacement receiver, also with microphone (M&RIE). Your clinic chooses strength and length.", options: [["1", "RIE receiver, length 0 to 4", 5900]] },
        { code: "FILTER", type: "Care and batteries", title: "Wax guards and microphone filters", text: "Packs of 8 pieces.", options: [["WAX", "Cerustop wax guards", 700], ["MRIE", "Microphone filters for M&RIE and rechargeable BTE", 700], ["RIE", "Microphone filters for RIE (Nexia, Vivia, Savi)", 700]] },
        { code: "MOLD", type: "Accessory", title: "Custom ear moulds", text: "Made from an impression of your ear, so a clinic visit is needed.", options: [["MICRO", "Micromould for RIE", 1500], ["HARD", "Hard BTE earmould", 1600], ["SOFT", "Soft BTE earmould", 1500]] },
        { code: "BAT", type: "Care and batteries", title: "Hearing aid batteries, pack of 6", text: "Zinc-air batteries. Check the size on your old battery.", options: [["10", "Size 10", 330], ["312", "Size 312", 330], ["13", "Size 13", 330], ["675", "Size 675", 330]] },
    ],
};
