/**
 * Unitron price list, effective 1 June 2026. Prices (MRP) in rupees. The list does not print a warranty.
 * The fitting ranges are read from the charts of the list.
 */
const LEVELS = [["9", 20], ["7", 20], ["5", 16], ["3", 12], ["1", 12]].map(([level, channels]) => ({ level, channels }));
const LI = { battery: "Lithium-ion", rechargeable: true };
const cell = (size) => ({ ...(size ? { battery: `Size ${size}` } : {}), rechargeable: false });
const packs = (one, pair, charger = "charger") => [{ text: `1 hearing aid + ${charger}`, code: "1C", prices: one }, { text: `2 hearing aids + ${charger}`, code: "KIT", prices: pair }];
const RIC = ["Receiver", "S, M, P or UP; the fitting range depends on the receiver your clinic fits", "Sound"];
const CUSTOM = ["Receiver", "M, P or SP; the fitting range depends on the receiver your clinic fits", "Sound"];
const COLOURS = ["Colours", "Platinum, pewter, charcoal, sand, amber, espresso", "Design"];
const DIRECT = ["Wireless", "Direct connectivity", "Connectivity"];
const NW = ["Wireless", "No", "Connectivity"];
const TELECOIL = ["Telecoil", "Yes", "Connectivity"];
const insera = (o) => ({ series: "Blu", levels: LEVELS, single: [265000, 172000, 91000, 52000, 43000], ...o });

module.exports = {
    brand: "Unitron",
    code: "UNI",
    source: "Unitron price list, 1 June 2026",
    approval: "Sonova does not allow its products to be shown or sold on an online platform without its written approval (page 14 of the price list)",
    aids: [
        { series: "Smile", code: "MOXI-SR", title: "Moxi S-R", styles: ["RIC"], range: [0, 105], ...LI, levels: LEVELS, packs: packs([323000, 223000, 134000, 91000, 81000], [610000, 410000, 232000, 146000, 126000], "ChargerGo"), specs: [RIC, ["Wireless", "Universal connectivity", "Connectivity"], ["Housing", "Water-resistant", "Protection"], ["Colours", "Platinum, pewter, charcoal (not in level 1), sand, amber, espresso", "Design"]] },
        { series: "Vivante", code: "MOXI-VR", title: "Moxi V-R", styles: ["RIC"], range: [0, 105], ...LI, levels: LEVELS, packs: packs([302000, 205000, 116000, 73000, 62000], [584000, 390000, 212000, 126000, 104000]), specs: [RIC, DIRECT, COLOURS] },
        { series: "Vivante", code: "STRIDE-VPR", title: "Stride V-PR", styles: ["BTE"], range: [0, 100], ...LI, levels: LEVELS, packs: packs([300000, 203000, 114000, 71000, 60000], [584000, 390000, 212000, 126000, 104000]), specs: [DIRECT, COLOURS] },
        { series: "Vivante", code: "STRIDE-VUP", title: "Stride V-UP", styles: ["BTE"], range: [40, 120], ...cell(), levels: LEVELS, single: [295000, 185000, 100000, 60000, 46000], specs: [DIRECT, COLOURS] },
        insera({ code: "INSERA-ITC", title: "Insera B W 312 Dir", styles: ["ITC"], range: [0, 100], ...cell(312), specs: [["Receiver", "M, P, SP or UP; the fitting range depends on the receiver your clinic fits", "Sound"], DIRECT] }),
        insera({ code: "INSERA-312NW", title: "Insera B-312 NW Omni", styles: ["CIC"], range: [0, 90], ...cell(312), specs: [CUSTOM, NW, TELECOIL] }),
        insera({ code: "INSERA-10NW", title: "Insera B-10 NW Omni", styles: ["CIC", "IIC"], range: [0, 90], ...cell(10), specs: [CUSTOM, NW, TELECOIL] }),
        { series: "Ativo", code: "ATIVO", title: "Ativo", ...cell(), channels: 12, models: [
            { code: "RIC", name: "RIC", style: "RIC", range: [0, 105], price: 37000 },
            { code: "BTE-M", name: "BTE M", style: "BTE", range: [0, 90], price: 37000 },
            { code: "BTE-SP", name: "BTE SP", style: "BTE", range: [30, 110], price: 37000 },
            { code: "BTE-UP", name: "BTE UP", style: "BTE", range: [40, 120], price: 37000 },
        ] },
    ],
    items: [
        { code: "CHG", type: "Charger", title: "Chargers", text: "Choose the charger that matches your hearing aid.", options: [["GO-RICS", "ChargerGo RIC S (Moxi S-R)", 18000], ["MOXIV", "Moxi V Charger (Moxi V-R)", 10000], ["COMBI", "Charger Combi BTE 2 (Stride V-PR)", 8000]] },
        { code: "TV", type: "Accessory", title: "TV Connector", text: "Streams the TV sound to the hearing aids.", options: [["1", "TV Connector", 17500]] },
        { code: "REMOTE", type: "Accessory", title: "Remote Control", text: "Small remote control for the hearing aids.", options: [["1", "Remote Control", 12000]] },
        { code: "PARTNERMIC", type: "Accessory", title: "PartnerMic", text: "Light wireless microphone that the other person wears.", options: [["1", "PartnerMic", 22000]] },
        { code: "ROGER", type: "Accessory", title: "Roger microphones", text: "Wireless microphones for conversations in noise. Work with any number of receivers.", options: [["SELECT3", "Roger Select 3", 105000], ["ON3", "Roger On 3", 125000]] },
        { code: "ROGERRX", type: "Accessory", title: "Roger receivers", text: "Connect hearing aids to Roger microphones.", options: [["NECKLOOP", "Roger NeckLoop 03", 36000], ["X", "Roger X 03, single receiver", 19000]] },
    ],
};
