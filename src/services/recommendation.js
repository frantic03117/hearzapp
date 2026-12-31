/**
 * Hearing aid recommendation from the hearing level of each ear.
 *
 * REVIEW WITH YOUR AUDIOLOGIST: all medical rules are in this file, nowhere else.
 *  - Degrees: ASHA / Clark 1981 (26-40 mild, 41-55 moderate, 56-70 moderately severe, 71-90 severe, 91+ profound).
 *    Up to 25 dB counts as normal, the same as in the doctor panel.
 *  - Styles by degree: Cleveland Clinic, UMass Memorial and HealthLink BC style guides. BTE covers mild to profound,
 *    RIC mild to severe, ITC mild to moderately severe, CIC / IIC mild to moderate.
 *  - More than 15 dB difference between the ears: ENT first (AAO-HNS "red flags").
 * `best` = first choice, `styles` = every style with enough power, best first.
 */
const DEGREES = [
    { upTo: 25, degree: "Normal", aid: false, best: [], styles: [], fitting: null },
    { upTo: 40, degree: "Mild", aid: true, best: ["RIC", "ITC", "CIC", "IIC"], styles: ["RIC", "ITC", "CIC", "IIC", "BTE"], fitting: "RIC with an open dome, or a small in-canal aid" },
    { upTo: 55, degree: "Moderate", aid: true, best: ["RIC"], styles: ["RIC", "BTE", "ITC", "CIC", "IIC"], fitting: "RIC with a closed dome or ear mould" },
    { upTo: 70, degree: "Moderately severe", aid: true, best: ["RIC", "BTE"], styles: ["RIC", "BTE", "ITC"], fitting: "RIC with a power receiver, or BTE, with an ear mould" },
    { upTo: 90, degree: "Severe", aid: true, best: ["BTE"], styles: ["BTE", "RIC"], fitting: "Power BTE with an ear mould" },
    { upTo: Infinity, degree: "Profound", aid: true, best: ["BTE"], styles: ["BTE"], fitting: "Super-power BTE with an ear mould" },
];
/** Normal average, but clearly reduced high tones (4 / 6 kHz): speech sounds unclear although it is loud enough. */
const HIGH_FREQUENCY = { degree: "High-frequency loss", aid: true, best: ["RIC"], styles: ["RIC", "BTE"], fitting: "RIC with an open dome" };
const HIGH_TONES = [3000, 4000, 6000];
const HIGH_TONE_LIMIT = 40; // dB HL
const ASYMMETRY_DB = 15;

/** Hearing level -> degree, styles, fitting. null = not tested. */
function forEar(db, points = []) {
    if (db === null || db === undefined || !Number.isFinite(Number(db))) return null;
    const level = DEGREES.find((d) => Number(db) <= d.upTo);
    if (!level.aid) {
        const high = points.filter((p) => HIGH_TONES.includes(p.frequency)).map((p) => p.decibal);
        if (high.length && high.reduce((a, b) => a + b, 0) / high.length > HIGH_TONE_LIMIT) return { db: Number(db), ...HIGH_FREQUENCY };
    }
    const { upTo, ...rest } = level;
    return { db: Number(db), ...rest };
}

const common = (lists) => lists.reduce((a, b) => a.filter((x) => b.includes(x)));

/**
 * @param left,right  { db, points } per ear (db null = not tested)
 * @param hhie        questionnaire result
 * @param age         years, when known
 */
function recommend({ left, right, hhie = null, age = null }) {
    const ears = { right: forEar(right.db, right.points), left: forEar(left.db, left.points) };
    const tested = Object.values(ears).filter(Boolean);
    const aided = tested.filter((e) => e.aid);
    const notes = [];
    const complaint = hhie && hhie.category !== "No handicap";
    const base = { ears, tested: tested.length > 0, needed: aided.length > 0, for: null, best: [], styles: [], fitting: null, see_doctor: false, notes };

    if (!tested.length) {
        notes.push("There is no hearing level yet. Take the hearing test or upload a report to get a recommendation.");
        return base;
    }
    if (tested.length === 1) notes.push(`The ${ears.left ? "right" : "left"} ear was not tested. Test it too before choosing a hearing aid.`);
    if (tested.length === 2 && Math.abs(ears.left.db - ears.right.db) > ASYMMETRY_DB) {
        base.see_doctor = true;
        notes.push(`One ear hears clearly worse than the other (${Math.round(Math.abs(ears.left.db - ears.right.db))} dB difference). See an ENT doctor to find the cause before buying a hearing aid.`);
    }
    if (!aided.length) {
        if (complaint) {
            base.see_doctor = true;
            notes.push("Your hearing level is normal, but your answers show difficulty hearing. Please talk to an ENT doctor or audiologist.");
        }
        return base;
    }

    // one style for both ears: it must be strong enough for each of them
    const worst = aided.reduce((a, b) => (b.db > a.db ? b : a));
    let styles = common([worst.styles, ...aided.map((e) => e.styles)]);
    let best = common([worst.best, ...aided.map((e) => e.best)]);
    if (!best.length) best = worst.best.filter((s) => styles.includes(s));
    let fitting = worst.fitting;
    if (age !== null && age < 18) {
        // the ear canal still grows
        styles = ["BTE"];
        best = ["BTE"];
        fitting = "BTE with a soft ear mould";
        base.see_doctor = true;
        notes.push("Hearing aids for children must be chosen and fitted by a paediatric audiologist.");
    }
    if (tested.some((e) => e.degree === "Profound")) {
        base.see_doctor = true;
        notes.push("With profound hearing loss a hearing aid may not be enough. Ask your ENT doctor whether a cochlear implant is an option.");
    }
    return {
        ...base,
        for: aided.length === 2 ? "both" : aided[0] === ears.right ? "right" : "left",
        best,
        styles: [...best, ...styles.filter((s) => !best.includes(s))],
        fitting,
    };
}

module.exports = { DEGREES, forEar, recommend };
