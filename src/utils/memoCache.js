/**
 * Tiny in-process cache for read-heavy public lists (test questions, settings).
 * Each "group" has a version; any write to a watched model bumps it, so stale entries are never served.
 */
const store = new Map(); // key -> { at, version, value }
const versions = new Map(); // group -> number

const version = (group) => versions.get(group) || 0;
function bump(...groups) {
    for (const g of groups) versions.set(g, version(g) + 1);
}

async function remember(group, key, ttlMs, compute) {
    const k = `${group}:${key}`;
    const hit = store.get(k);
    if (hit && hit.version === version(group) && Date.now() - hit.at < ttlMs) return hit.value;
    const value = await compute();
    store.set(k, { at: Date.now(), version: version(group), value });
    if (store.size > 500) store.delete(store.keys().next().value); // keep memory bounded
    return value;
}

/** Bump `groups` after any write to this schema (save, updates, deletes, insertMany). */
function invalidateOnWrite(schema, ...groups) {
    const ops = ["save", "insertMany", "findOneAndUpdate", "updateOne", "updateMany", "replaceOne",
        "deleteOne", "deleteMany", "findOneAndDelete", "findOneAndReplace"];
    for (const op of ops) schema.post(op, () => bump(...groups));
}

module.exports = { remember, bump, invalidateOnWrite };
