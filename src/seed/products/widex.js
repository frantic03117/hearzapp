/**
 * Widex retail price list, effective 23 January 2026. Prices (unit price) in rupees; accessory prices include GST.
 * single = one hearing aid, kit = two hearing aids with charger, in the order of `levels`.
 */
const four = (channels) => ["440", "330", "220", "110"].map((level, i) => ({ level, ...(channels ? { channels: channels[i] } : {}), warranty: i < 2 ? "4 years" : "2 years" }));
const LEVELS = [["100", 6], ["50", 4], ["30", 4]].map(([level, channels]) => ({ level, channels, warranty: "2 years" }));
const LI = { battery: "Lithium-ion", rechargeable: true };
const cell = (size) => ({ battery: `Size ${size}`, rechargeable: false });
const DIRECT = { connectivity: "Bluetooth" };
const RECEIVER = ["Receiver", "The fitting range depends on the receiver your clinic fits", "Sound"];
const MFI = (text) => ["Phone streaming", text, "Connectivity"];
const LE = MFI("MFi (iPhone), ASHA (Android) and LE Audio");
const ASHA = MFI("MFi (iPhone) and ASHA (Android)");
const IPHONE = MFI("MFi (iPhone)");

const allure = (o) => ({ series: "Allure", levels: four([15, 12, 10, 8]), ...LI, ...DIRECT, ...o, single: [410000, 250000, 150000, 95000], kit: [800000, 480000, 290000, 180000], specs: [LE, ["App", "Widex Allure", "Connectivity"], ...(o.specs || [])] });
const moment = (o) => ({ series: "Moment", levels: four([15, 12, 10, 6]), ...o, specs: [["App", "Widex Moment", "Connectivity"], ...(o.specs || [])] });
const magnify = (o) => ({ series: "Magnify", levels: LEVELS, ...o });
const enjoy = (o) => ({ series: "Enjoy", levels: LEVELS, ...o });
const evoke = (o) => ({ series: "Evoke", levels: four(null), single: [200000, 140000, 80000, 65000], ...o });

module.exports = {
    brand: "Widex",
    code: "WDX",
    source: "Widex retail price list, 23 January 2026",
    aids: [
        allure({ code: "ARRD1", title: "Allure RIC R D", styles: ["RIC"], range: [0, 110], specs: [RECEIVER] }),
        allure({ code: "ABRD1", title: "Allure BTE R D", styles: ["BTE"], range: [0, 105] }),
        allure({ code: "ACRD1", title: "Allure ITE R D", styles: ["ITC", "ITE"], range: [0, 95] }),

        moment({ code: "MRRLD", title: "Moment SmartRIC R D", styles: ["RIC"], form: "Slim RIC", range: [0, 110], ...LI, ...DIRECT, kit: [750000, 450000, 245000, 155000], specs: [ASHA, RECEIVER] }),
        moment({ code: "MRR4D", title: "Moment sRIC R D", styles: ["RIC"], range: [0, 110], ...LI, ...DIRECT, single: [360000, 210000, 125000, 80000], kit: [700000, 400000, 230000, 145000], specs: [ASHA, RECEIVER] }),
        moment({ code: "MRB2D", title: "Moment RIC 312 D", styles: ["RIC"], range: [0, 115], ...cell(312), ...DIRECT, single: [335000, 190000, 110000, 70000], specs: [ASHA, RECEIVER] }),
        moment({ code: "MRB0", title: "Moment RIC 10", styles: ["RIC"], range: [0, 90], ...cell(10), single: [330000, 190000, 110000, 70000], specs: [RECEIVER] }),
        moment({ code: "MBR3D", title: "Moment BTE R D", styles: ["BTE"], range: [0, 105], ...LI, ...DIRECT, single: [340000, 200000, 118000, 75000], kit: [660000, 380000, 220000, 140000], specs: [ASHA] }),
        moment({ code: "MBB3D", title: "Moment BTE 13 D", styles: ["BTE"], range: [0, 105], ...cell(13), ...DIRECT, single: [330000, 190000, 110000, 70000], specs: [ASHA] }),
        moment({ code: "MBB2", title: "Moment BTE 312", styles: ["BTE"], range: [0, 95], ...cell(312), single: [325000, 190000, 110000, 70000] }),
        moment({ code: "M-XP", title: "Moment ITC", styles: ["ITC"], range: [0, 85], ...cell(312), single: [315000, 190000, 110000, 70000] }),
        moment({ code: "M-CIC", title: "Moment CIC", styles: ["CIC"], range: [0, 90], ...cell(10), single: [315000, 190000, 110000, 70000] }),
        moment({ code: "M-CICM", title: "Moment CIC Micro", styles: ["CIC"], range: [0, 90], ...cell(10), single: [315000, 190000, 110000, 70000] }),

        magnify({ code: "MAG-MRR2D", title: "Magnify mRIC R D", styles: ["RIC"], range: [0, 110], ...LI, ...DIRECT, single: [59990, 45990, null], kit: [115000, 87990, null], specs: [ASHA, RECEIVER] }),
        magnify({ code: "MAG-MRB2D", title: "Magnify RIC 312 D", styles: ["RIC"], range: [0, 115], ...cell(312), ...DIRECT, single: [48500, 38500, null], specs: [ASHA, RECEIVER] }),
        magnify({ code: "MAG-MRB0", title: "Magnify RIC 10", styles: ["RIC"], range: [0, 90], ...cell(10), single: [48500, 35500, 25500], specs: [RECEIVER] }),
        magnify({ code: "MAG-MBR3D", title: "Magnify BTE R D", styles: ["BTE"], range: [0, 105], ...LI, ...DIRECT, single: [55990, 42990, null], kit: [110000, 82990, null], specs: [ASHA] }),
        magnify({ code: "MAG-MBB3D", title: "Magnify BTE 13 D", styles: ["BTE"], range: [0, 105], ...cell(13), ...DIRECT, single: [48500, 35500, null], specs: [ASHA] }),
        magnify({ code: "MAG-MBB2", title: "Magnify BTE 312", styles: ["BTE"], range: [0, 95], ...cell(312), single: [48500, 35500, 25500] }),
        magnify({ code: "MAG-XP", title: "Magnify ITC", styles: ["ITC"], range: [0, 85], ...cell(312), single: [48500, 35500, 25500] }),
        magnify({ code: "MAG-CIC", title: "Magnify CIC", styles: ["CIC"], range: [0, 90], ...cell(10), single: [48500, 35500, 25500] }),
        magnify({ code: "MAG-CICM", title: "Magnify CIC Micro", styles: ["CIC"], range: [0, 90], ...cell(10), single: [48500, 35500, 25500] }),

        enjoy({ code: "ENJ-F2", title: "Enjoy RIC 312 D", styles: ["RIC"], range: [0, 115], ...cell(312), ...DIRECT, single: [45990, 34990, null], specs: [IPHONE, RECEIVER] }),
        enjoy({ code: "ENJ-FS", title: "Enjoy RIC 312", styles: ["RIC"], range: [0, 115], ...cell(312), single: [45990, 28990, null], specs: [RECEIVER] }),
        enjoy({ code: "ENJ-ERB0", title: "Enjoy RIC 10 (ERB0)", styles: ["RIC"], range: [0, 90], ...cell(10), single: [45990, null, null], specs: [RECEIVER] }),
        enjoy({ code: "ENJ-PA", title: "Enjoy RIC 10 (PA)", styles: ["RIC"], range: [0, 90], ...cell(10), single: [45990, null, null], specs: [RECEIVER] }),
        enjoy({ code: "ENJ-EBB3D", title: "Enjoy BTE 13 D", styles: ["BTE"], range: [0, 105], ...cell(13), ...DIRECT, single: [45990, 34990, null], specs: [IPHONE] }),
        enjoy({ code: "ENJ-FP", title: "Enjoy BTE 13 Power", styles: ["BTE"], range: [20, 110], ...cell(13), single: [45990, 28990, 23990] }),
        enjoy({ code: "ENJ-FA", title: "Enjoy BTE 312 (FA)", styles: ["BTE"], range: [0, 95], ...cell(312), single: [45990, 28990, 23990] }),
        enjoy({ code: "ENJ-FM", title: "Enjoy BTE 312 (FM)", styles: ["BTE"], range: [0, 95], ...cell(312), single: [45990, 28990, 23990] }),
        enjoy({ code: "ENJ-XP", title: "Enjoy ITC", styles: ["ITC"], range: [0, 85], ...cell(312), single: [45990, 28990, 23990] }), // printed as "23.990"
        enjoy({ code: "ENJ-CIC", title: "Enjoy CIC", styles: ["CIC"], range: [0, 90], ...cell(10), single: [45990, 28990, null] }),
        enjoy({ code: "ENJ-CICM", title: "Enjoy CIC Micro", styles: ["CIC"], range: [0, 90], ...cell(10), single: [45990, 28990, null] }),

        // two prices of this family are printed as "1,40000"
        evoke({ code: "EVK-ERB2D", title: "Evoke RIC 312 Direct (ERB2D)", styles: ["RIC"], range: [0, 115], ...cell(312), ...DIRECT, specs: [IPHONE, RECEIVER] }),
        evoke({ code: "EVK-F2", title: "Evoke RIC 312 Direct (F2)", styles: ["RIC"], range: [0, 115], ...cell(312), ...DIRECT, specs: [IPHONE, RECEIVER] }),
        evoke({ code: "EVK-FS", title: "Evoke RIC 312", styles: ["RIC"], range: [0, 115], ...cell(312), specs: [RECEIVER] }),
        evoke({ code: "EVK-ERB0", title: "Evoke RIC 10", styles: ["RIC"], range: [0, 90], ...cell(10), specs: [RECEIVER] }),
        evoke({ code: "EVK-EBB3D", title: "Evoke BTE 13 Direct", styles: ["BTE"], range: [0, 105], ...cell(13), ...DIRECT, specs: [IPHONE] }),
        evoke({ code: "EVK-FA", title: "Evoke BTE 312", styles: ["BTE"], range: [0, 95], ...cell(312) }),
        evoke({ code: "EVK-FM", title: "Evoke Mini BTE 312", styles: ["BTE"], range: [0, 95], ...cell(312) }),
        evoke({ code: "EVK-XP", title: "Evoke ITC", styles: ["ITC"], range: [0, 85], ...cell(312) }),
        evoke({ code: "EVK-CIC", title: "Evoke CIC", styles: ["CIC"], range: [0, 90], ...cell(10) }),
        evoke({ code: "EVK-CICM", title: "Evoke CIC Micro", styles: ["CIC"], range: [0, 90], ...cell(10) }),
        evoke({ code: "EVK-FP", title: "Evoke Power BTE", styles: ["BTE"], range: [20, 110], ...cell(13) }),
    ],
    items: [
        { code: "CHG", type: "Charger", title: "Chargers", warranty: "1 year", text: "Choose the charger that matches your hearing aid.", options: [
            ["WPT301", "Allure RIC / BTE, Standard (WPT301)", 11000], ["WPP101", "Allure RIC, Portable (WPP101)", 13000], ["WPC301", "Allure RIC / BTE, Charge N Clean (WPC301)", 15000], ["WPT501", "Allure ITE (WPT501)", 15000],
            ["WPP401", "Moment SmartRIC, Portable (WPP401)", 13000], ["WPT103", "Moment sRIC, Standard (WPT103)", 11000], ["WPC101", "Moment sRIC, Charge N Clean (WPC101)", 15000],
            ["WPT202", "Moment / Magnify BTE, Standard (WPT202)", 11000], ["WPC201", "Moment / Magnify BTE, Charge N Clean (WPC201)", 15000], ["WPT102", "Magnify mRIC, Standard (WPT102)", 11000],
        ] },
        { code: "CROS", type: "CROS system", title: "CROS / BiCROS", text: "Sends the sound from the ear that cannot be helped with a hearing aid to the better ear.", options: [["FS", "CROS / BiCROS FS", 30000], ["FA", "CROS / BiCROS FA", 30000]] },
        { code: "TVPLAY", type: "Accessory", title: "TV Play", text: "Streams the TV sound to the hearing aids.", options: [["2", "TV Play 2 (Allure, Moment, Evoke)", 17990], ["1", "TV Play", 17990]] },
        { code: "ASSIST", type: "Accessory", title: "Sound Assist", text: "Partner and table microphone, hands-free phone calls and remote control.", options: [["1", "Sound Assist", 20000]] },
        { code: "CONNECT", type: "Accessory", title: "Sound Connect", text: "USB adapter that streams the sound of a computer to the hearing aids, up to 8 m away.", options: [["1", "Sound Connect", 8000]] },
        { code: "COMDEX", type: "Accessory", title: "COM-DEX", text: "Hands-free phone calls through a neck loop, up to 8 hours of streaming.", options: [["1", "COM-DEX", 12000]] },
        { code: "RCDEX", type: "Accessory", title: "RC-DEX", text: "Small remote control for program and volume.", options: [["1", "RC-DEX", 9000]] },
        { code: "REMOTELINK", type: "Accessory", title: "Remote Link", text: "For remote fine-tuning by your hearing care professional with the Widex Remote Care app.", options: [["1", "Remote Link", 15000]] },
        { code: "BAT", type: "Care and batteries", title: "Hearing aid batteries, pack of 6", text: "Zinc-air batteries. Check the size on your old battery.", options: [["10", "Size 10", 330], ["312", "Size 312", 330], ["13", "Size 13", 330], ["675", "Size 675", 330]] },
        { code: "CARE", type: "Care and batteries", title: "Cleaning and drying", text: "Keeps the hearing aids clean and dry.", options: [["CLEAN", "Cleaning Kit", 138], ["DRY", "Dry Kit", 177], ["WAX", "Wax Guard Kit, 8 pieces", 348], ["LUX", "Perfect Dry Lux", 5990]] },
        { code: "RCV", type: "Accessory", title: "EasyWear receivers", text: "Replacement receivers for RIC hearing aids, left or right. Your clinic chooses strength and length.", options: [
            ...["S", "M", "P", "HP"].map((p) => [p, `${p} receiver`, 4130]), ...["M", "P", "HP"].map((p) => [`V2-${p}`, `Version 2, ${p} receiver`, 4484]),
        ] },
        { code: "TUBE", type: "Accessory", title: "EasyWear thin tubes", text: "Left or right. Your clinic chooses the length.", options: [["09", "0.9", 590], ["14", "1.4", 708], ["09V2", "0.9 V2", 826], ["14V2", "1.4 V2", 826]] },
        { code: "TIPS", type: "Accessory", title: "EasyWear instant eartips, 10 pieces", text: "Tell the clinic your size.", options: [
            ["OPEN", "Open", 708], ["OPENROUND", "Open round", 708], ["TULIP", "Tulip", 708], ["ROUND1", "Round, one vent", 708], ["ROUND2", "Round, two vents", 708], ["SLVVENT", "Sleeve vented", 708], ["SLVPOWER", "Sleeve power", 708], ["DOUBLE", "Double", 708],
        ] },
        { code: "MOLD", type: "Accessory", title: "Custom eartips and moulds", text: "Made from an impression of your ear, so a clinic visit is needed.", options: [["RIC", "RIC custom hard eartip", 1168], ["HARD", "BTE hard mould", 900], ["SOFT", "BTE soft mould", 1100]] },
        { code: "BTEFIT", type: "Accessory", title: "BTE fitting parts", text: "Small parts for behind-the-ear hearing aids.", options: [["ASSEMBLY", "BTE eartip with tube", 118], ["LBEND", "BTE L bend", 41], ["EARTIP", "BTE ear tip (S, M, L)", 59]] },
    ],
};
