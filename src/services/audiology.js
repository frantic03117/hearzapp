/**
 * Hearing-level helpers shared by the ear test, the uploaded-report and the test-report endpoints.
 */

/** Audiometric test frequencies (Hz), including the inter-octave 750, 1500, 3000 and 6000. */
const AUDIO_FREQS = [125, 250, 500, 750, 1000, 1500, 2000, 3000, 4000, 6000, 8000];
/** Frequencies of the pure-tone average used for the report. */
const PTA_FREQS = [500, 1000, 2000];

/** Apps sometimes send kHz (0.5, 1, 6) instead of Hz – store everything in Hz. */
function normFreq(f) {
    const n = Number(f);
    if (!Number.isFinite(n) || n <= 0) return NaN;
    return Math.round(n <= 20 ? n * 1000 : n);
}

/** A hearing level in dB HL is valid between -10 and 120. */
function validDb(v) {
    if (v === undefined || v === null || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= -10 && n <= 120 ? n : NaN;
}

/**
 * Clean ear points: numbers, Hz, one value per frequency (a later value replaces an earlier one), sorted.
 */
function mergePoints(...lists) {
    const map = new Map();
    for (const list of lists) {
        for (const p of list || []) {
            const f = normFreq(p?.frequency);
            const db = Number(p?.decibal);
            if (!Number.isFinite(f) || !Number.isFinite(db)) continue;
            map.set(f, { frequency: f, decibal: db });
        }
    }
    return [...map.values()].sort((a, b) => a.frequency - b.frequency);
}

/**
 * Average hearing level of one ear: PTA of 500 / 1000 / 2000 Hz when tested,
 * otherwise the average of whatever frequencies were tested. null = no data.
 */
function earAverage(points) {
    const pts = mergePoints(points);
    if (!pts.length) return null;
    const pta = pts.filter((p) => PTA_FREQS.includes(p.frequency));
    const use = pta.length ? pta : pts;
    return Math.round((use.reduce((s, p) => s + p.decibal, 0) / use.length) * 10) / 10;
}

module.exports = { AUDIO_FREQS, PTA_FREQS, normFreq, validDb, mergePoints, earAverage };
