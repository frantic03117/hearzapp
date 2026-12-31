/**
 * Signia retail price list, effective 5 October 2026. Prices (MRP) in rupees; accessory prices include GST.
 * single = one hearing aid, kit = two hearing aids with a standard charger, in the order of `levels`.
 */
const four = (channels) => ["7", "5", "3", "2", "1"].map((level, i) => ({ level, channels: channels[i], warranty: i < 2 ? "4 years" : "2 years" }));
const IX = four([48, 36, 32, 24, 16]);
const AX = four([48, 32, 24, 16, 16]);
const two = (list) => list.map(([level, channels]) => ({ level, channels, warranty: "2 years" }));

const RECEIVER = ["Receiver", "The fitting range depends on the receiver your clinic fits", "Sound"];
const COLOUR = ["Colour", "Beige is standard; other colours take about 3 weeks", "Design"];
const T_MODEL = ["Telecoil", "Also made as T model with telecoil, at the same price", "Connectivity"];
const POWER_MPSP = ["Power", "Made as M, P and SP model at the same price; the clinic chooses by hearing level", "Sound"];
const LI = { battery: "Lithium-ion", rechargeable: true };
const ix = (o) => ({ series: "IX", levels: IX, ...o });
const ax = (o) => ({ series: "AX", levels: AX, ...o });
const CROS_PACK = "1 hearing aid + CROS transmitter + charger";
const CROS = [["For", "One ear that cannot be helped with a hearing aid", "Use"], ["CROS warranty", "1 year", "Warranty"]];

module.exports = {
    brand: "Signia",
    code: "SIG",
    source: "Signia retail price list, 5 October 2026",
    aids: [
        // ---- Integrated Xperience
        ix({ code: "PURE-IX", title: "Pure Charge&Go IX", styles: ["RIC"], range: [10, 115], ...LI, single: [389990, 249990, 179990, 107990, 77990], kit: [769990, 479990, 346990, 204990, 144990], specs: [T_MODEL, RECEIVER, COLOUR] }),
        ix({ code: "PUREBCT-IX", title: "Pure Charge&Go BCT IX", styles: ["RIC"], range: [10, 115], ...LI, single: [409990, 279990, 189990, 109990, 84990], kit: [799990, 529990, 369990, 209990, 149990], specs: [RECEIVER, COLOUR] }),
        ix({ code: "STYLETTO-IX", title: "Styletto IX", styles: ["RIC"], form: "Slim RIC", range: [10, 110], ...LI, kit: [724990, 499990, 349990, 209990, 149990], specs: [RECEIVER, COLOUR] }),
        ix({ code: "MOTION-IX", title: "Motion Charge&Go IX", styles: ["BTE"], range: [10, 120], ...LI, single: [389990, 249990, 179990, 107990, 77990], kit: [769990, 479990, 346990, 204990, 144990], specs: [POWER_MPSP, ["SP model", "36 channels in level 7", "Sound"], COLOUR] }),
        ix({ code: "ACTIVE-IX", title: "Active IX", styles: ["ITE"], form: "Instant fit ITE", range: [10, 80], ...LI, levels: [{ level: "Pro", channels: 48, warranty: "4 years" }, { level: "Standard", channels: 16, warranty: "2 years" }], kit: [324990, 159990] }),
        ix({ code: "SILK-IX", title: "Silk Charge&Go IX", styles: ["CIC"], form: "Instant fit CIC", range: [10, 80], ...LI, kit: [724990, 433990, 314990, 199990, 139990] }),
        ix({ code: "INSIOCIC-IX", title: "Insio Charge&Go CIC IX", styles: ["CIC"], range: [10, 100], ...LI, single: [389990, 249990, 179990, 107990, 77990], kit: [769990, 479990, 346990, 204990, 144990] }),
        ix({ code: "INSIO-IX", title: "Insio IX", styles: ["ITC", "ITE", "CIC", "IIC"], range: [10, 100], rechargeable: false, single: [325990, 194990, 115990, 74990, 51990] }),
        // ---- Augmented Xperience
        ax({ code: "PURE-AX", title: "Pure Charge&Go AX", styles: ["RIC"], range: [10, 115], ...LI, single: [380990, 239990, 175990, 99990, 72990], kit: [745990, 464990, 335990, 189990, 134990], specs: [T_MODEL, RECEIVER, COLOUR] }),
        ax({ code: "STYLETTO-AX", title: "Styletto AX", styles: ["RIC"], form: "Slim RIC", range: [10, 110], ...LI, kit: [699990, 468990, 342990, 199990, 139990], specs: [RECEIVER, COLOUR] }),
        ax({ code: "PURE312-AX", title: "Pure 312 AX", styles: ["RIC"], range: [10, 115], battery: "Size 312", rechargeable: false, single: [330990, 209990, 149990, 74990, 52990], specs: [RECEIVER, COLOUR] }),
        ax({ code: "INSIO-AX", title: "Insio Charge&Go AX", styles: ["ITC", "ITE"], range: [10, 110], ...LI, single: [380990, 239990, 175990, 99990, 72990], kit: [745990, 464990, 335990, 189990, 134990] }),
        // ---- X and Nx
        { series: "X", levels: AX, code: "MOTION-X", title: "Motion Charge&Go X", styles: ["BTE"], range: [10, 120], ...LI, single: [332990, 212990, 118990, 75990, 59990], kit: [650990, 409990, 230990, 136990, 104990], specs: [["Power", "Made as standard, P and SP model at the same price; the clinic chooses by hearing level", "Sound"], ["SP model", "34 channels in level 7", "Sound"], COLOUR] },
        { series: "X", levels: AX, code: "SILK-X", title: "Silk X", styles: ["CIC"], form: "Instant fit CIC", range: [10, 80], rechargeable: false, single: [314990, 188990, 136990, 62990, 46990] },
        { series: "Nx", levels: AX, code: "INSIO-NX", title: "Insio Nx", styles: ["ITE", "ITC", "CIC", "IIC"], range: [10, 110], rechargeable: false, single: [314990, 189990, 109990, 59990, 44990] },
        // ---- Intuis 4, Orion, Sirion
        { series: "Intuis 4", code: "INTUIS4", title: "Intuis 4", styles: ["BTE"], range: [10, 120], rechargeable: false, levels: [{ level: "4.7", channels: 48, warranty: "4 years" }, { level: "4.5", channels: 32, warranty: "4 years" }, ...two([["4.3", 24], ["4.2", 16], ["4.1", 16], ["4.0", 12]])], single: [215990, 136990, 79990, 43990, 37990, 31990], specs: [POWER_MPSP, ["Streaming", "Direct streaming is not available in level 4.0", "Connectivity"], COLOUR] },
        { series: "Orion", code: "ORION-BTE", title: "Orion Charge&Go BTE", styles: ["BTE"], range: [10, 120], ...LI, water: "IP68", levels: two([["200", 16], ["100", 16], ["75", 12], ["50", 8]]), single: [42990, 40990, 35990, 32990], specs: [["Power", "Made as P and SP model at the same price", "Sound"], ["Telecoil", "Levels 200 and 100 also come as T model, at the same price", "Connectivity"], ["Charger", "Not included, sold separately (Multi-Charger)", "Power"], COLOUR] },
        { series: "Orion", code: "ORION-RIC", title: "Orion Charge&Go RIC", styles: ["RIC"], range: [10, 115], ...LI, water: "IP68", levels: two([["200", 16], ["100", 16], ["75", 12], ["50", 8]]), single: [42990, 40990, 35990, 32990], specs: [["Charger", "Not included, sold separately (Multi-Charger)", "Power"], RECEIVER, COLOUR] },
        { series: "Sirion Connect", code: "SIRION", title: "Sirion Connect 75", water: "IP68", warranty: "2 years", channels: 12, models: [
            { code: "RIC", name: "75 RIC", style: "RIC", range: [10, 115], price: 32990 },
            { code: "P", name: "P 75", style: "BTE", range: [10, 115], price: 32990 },
            { code: "SP", name: "SP 75", style: "BTE", range: [10, 120], price: 32990 },
        ], specs: [["Charger", "Works with the Multi-Charger", "Power"], COLOUR] },
        // ---- Essential and Basic
        { series: "Intuis 3", code: "INTUIS3", title: "Intuis 3", rechargeable: false, warranty: "2 years", channels: 12, models: [
            { code: "312", name: "312", style: "RIC", range: [10, 115], price: 26990, battery: "Size 312" },
            { code: "SP", name: "SP", style: "BTE", range: [20, 120], price: 26990 },
            { code: "P", name: "P", style: "BTE", range: [10, 110], price: 26990 },
            { code: "M", name: "M", style: "BTE", range: [10, 90], price: 26990 },
            { code: "S", name: "S", style: "BTE", range: [0, 80], price: 26990 },
            { code: "CLICK-ITC", name: "Click", style: "ITC", range: [10, 90], price: 26990 },
            { code: "CLICK-CIC", name: "Click", style: "CIC", range: [10, 90], price: 26990 },
            { code: "CUSTOM-ITE", name: "Custom", style: "ITE", range: [10, 110], price: 31990 },
            { code: "CUSTOM-ITC", name: "Custom", style: "ITC", range: [10, 110], price: 31990 },
            { code: "CUSTOM-CIC", name: "Custom", style: "CIC", range: [10, 110], price: 31990 },
        ] },
        { series: "Prompt", code: "PROMPT", title: "Prompt", rechargeable: false, warranty: "2 years", channels: 8, models: [
            { code: "SP", name: "SP", style: "BTE", range: [20, 120], price: 21990 },
            { code: "P", name: "P", style: "BTE", range: [10, 110], price: 21990 },
            { code: "S", name: "S", style: "BTE", range: [0, 80], price: 21990 },
            { code: "CLICK-ITC", name: "Click", style: "ITC", range: [10, 90], price: 21990 },
            { code: "CLICK-CIC", name: "Click", style: "CIC", range: [10, 90], price: 21990 },
            { code: "CUSTOM-ITC", name: "Custom", style: "ITC", range: [10, 110], price: 27990 },
            { code: "CUSTOM-CIC", name: "Custom", style: "CIC", range: [10, 110], price: 27990 },
        ] },
        { series: "Run", code: "RUN", title: "Run", rechargeable: false, warranty: "2 years", channels: 8, models: [
            { code: "SP", name: "SP", style: "BTE", range: [60, 120], price: 18990 },
            { code: "P", name: "P", style: "BTE", range: [20, 100], price: 18990 },
            { code: "CLICK-ITC", name: "Click", style: "ITC", range: [10, 80], price: 18990 },
            { code: "CLICK-CIC", name: "Click", style: "CIC", range: [10, 80], price: 18990 },
        ] },
        { series: "Fun", code: "FUN", title: "Fun", rechargeable: false, warranty: "2 years", channels: 6, models: [
            { code: "SP", name: "SP", style: "BTE", range: [60, 120], price: 13990 },
            { code: "P", name: "P", style: "BTE", range: [20, 100], price: 13990 },
        ] },
        { series: "Fast", code: "FAST", title: "Fast P", rechargeable: false, warranty: "2 years", channels: 4, models: [
            { code: "P", name: "P", style: "BTE", range: [20, 100], price: 10990 },
        ] },
        // ---- CROS kits
        ix({ code: "CROS-STYLETTO-IX", type: "CROS system", title: "Styletto CROS IX kit", styles: ["RIC"], form: "Slim RIC", ...LI, pack: CROS_PACK, single: [412990, 299990, 224990, 154990, 124990], specs: CROS }),
        ix({ code: "CROS-SILK-IX", type: "CROS system", title: "Silk Charge&Go CROS IX kit", styles: ["CIC"], form: "Instant fit CIC", ...LI, pack: CROS_PACK, single: [412990, 266990, 207990, 149990, 119990], specs: CROS }),
        ix({ code: "CROS-ACTIVE-IX", type: "CROS system", title: "Active CROS IX kit", styles: ["ITE"], form: "Instant fit ITE", ...LI, pack: CROS_PACK, levels: [{ level: "Pro", warranty: "4 years" }, { level: "Standard", warranty: "2 years" }], single: [212990, 129990], specs: CROS }),
        ax({ code: "CROS-STYLETTO-AX", type: "CROS system", title: "Styletto CROS AX kit", styles: ["RIC"], form: "Slim RIC", ...LI, pack: CROS_PACK, single: [399990, 284990, 221990, 149990, 119990], specs: CROS }),
    ],
    items: [
        { code: "CROSTX", type: "CROS system", title: "CROS / BiCROS transmitters", warranty: "1 year", text: "Sends the sound from the ear that cannot be helped with a hearing aid to the better ear. Choose the one that matches your hearing aid.", options: [
            ["PURE-IX", "Pure Charge&Go IX", 35990], ["PUREBCT-IX", "Pure Charge&Go BCT IX", 35990], ["STYLETTO-IX", "Styletto IX", 39990], ["SILK-IX", "Silk Charge&Go IX", 39990], ["ACTIVE-IX", "Active IX", 39990],
            ["STYLETTO-AX", "Styletto AX", 39990], ["PURE-AX", "Pure Charge&Go AX", 35990], ["PURE312-AX", "Pure 312 AX (battery 312)", 29490], ["SILK-X", "Silk X (battery 10)", 29490],
        ] },
        { code: "CHG", type: "Charger", title: "Chargers", warranty: "1 year", text: "Choose the charger that matches your hearing aid.", options: [
            ["PURE-PORT", "Pure Portable Charger", 7990], ["PURE-DESK", "Desktop Charger Pure", 5990], ["PURE-DRY", "Dry&Clean Charger Pure", 11990],
            ["STY-IX", "Styletto IX Charger", 11990], ["STY-AX", "Styletto AX Charger", 11990], ["STY-DRY", "Dry&Clean Charger Styletto", 11990],
            ["MOTION-DESK", "Desktop Charger Motion M/P/SP", 5990], ["MOTION-DRY", "Dry&Clean Charger Motion P/SP", 11990],
            ["ACTIVE", "Active IX Charger", 11990], ["SILK", "Silk Charger", 11990], ["INSIO-CIC", "Insio Charge&Go CIC IX Charger", 11990], ["INSIO-AX", "Desktop Charger Insio AX", 11990],
            ["MULTI", "Multi-Charger (Orion, Sirion, Pure, Motion)", 4490],
        ] },
        { code: "TVSOUND", type: "Accessory", title: "TV Sound", warranty: "1 year", text: "Streams the TV sound to the hearing aids.", options: [["1", "TV Sound", 17700]] },
        { code: "SLTV", type: "Accessory", title: "StreamLine TV", warranty: "1 year", text: "Streams the TV sound to the hearing aids.", options: [["1", "StreamLine TV", 19470]] },
        { code: "SLMIC", type: "Accessory", title: "StreamLine Mic", warranty: "1 year", text: "Streaming and remote microphone for Signia hearing aids.", options: [["1", "StreamLine Mic", 22000]], specs: [["Not for", "Pure Charge&Go BCT IX", "Compatibility"]] },
        { code: "REMOTE", type: "Accessory", title: "Remote Control", warranty: "1 year", text: "Remote control for Signia hearing aids.", options: [["1", "Remote Control", 7670]] },
        { code: "BAT", type: "Care and batteries", title: "Hearing aid batteries", text: "Zinc-air batteries, mercury free. Check the size on your old battery.", options: [["10", "Size 10", 51], ["312", "Size 312", 51], ["13", "Size 13", 51], ["675", "Size 675", 51]] },
        { code: "CARE", type: "Care and batteries", title: "Cleaning and drying", text: "Keeps the hearing aids clean and dry.", options: [["CLEAN", "Cleaning Kit", 590], ["DRY", "Drying Kit", 150], ["QUICK", "Quick Guard Kit (in-the-ear models)", 530], ["WAX", "miniReceiver Waxguard Set, 10 pieces", 650]] },
        { code: "RCV", type: "Accessory", title: "miniReceivers", text: "Replacement receivers for RIC hearing aids, left or right. Your clinic chooses strength and length.", options: [
            ...["S", "M", "P", "HP"].map((p) => [`20-${p}`, `miniReceiver 2.0 ${p}`, 5890]), ...["S", "M", "P", "HP"].map((p) => [`30-${p}`, `miniReceiver 3.0 ${p}`, 5890]),
        ] },
        { code: "EARWEAR", type: "Accessory", title: "Domes, sleeves and eartips", text: "Packs of 6 pieces. Tell the clinic your size.", options: [
            ["DOME-OPEN", "Click Domes open", 932], ["DOME-CLOSED", "Click Domes closed", 932], ["DOME-DOUBLE", "Click Domes double", 932],
            ["SLV-VENT", "Sleeves vented", 1168], ["SLV-CLOSED", "Sleeves closed", 1168],
            ["SLV3-VENT", "Sleeves 3.0 vented", 1190], ["SLV3-CLOSED", "Sleeves 3.0 closed", 1190], ["SLV3-POWER", "Sleeves 3.0 power", 1190],
            ["TIP3-OPEN", "Eartips 3.0 open", 790], ["TIP3-CLOSED", "Eartips 3.0 closed", 790],
        ] },
        { code: "TUBE", type: "Accessory", title: "ThinTube 3.0 sets", text: "Set for the left and right ear.", options: [["30", "ThinTube 3.0", 490], ["30P", "ThinTube 3.0 P", 490]] },
        { code: "BTEFIT", type: "Accessory", title: "BTE fitting parts", text: "Small parts for behind-the-ear hearing aids.", options: [
            ["COMFORT", "Comfort Coupling Set (Prompt, Run, Fun)", 236], ["SIMPLE", "Simple Coupling Set (Fast)", 177], ["ASSEMBLY", "BTE Eartip Assembly (eartip, elbow, tube)", 118],
            ["ELBOW", "BTE Eartip Joint Elbow", 41], ["EARTIP", "BTE Eartip, any size", 59], ["HUCKI", "BTE Hucki Holder, one pair", 148], ["COLOUR", "Colour Exchange Kit", 1522],
        ] },
        { code: "MOLD", type: "Accessory", title: "Custom moulds and swim plug", text: "Made from an impression of your ear, so a clinic visit is needed.", options: [["RIC", "Receiver Mold", 1168], ["HARD", "UV Hard Pocket / BTE Earmold", 900], ["SOFT", "Silicon Soft Pocket / BTE Earmold", 1100], ["SWIM", "Custom Swim Plug", 1100]] },
    ],
};
