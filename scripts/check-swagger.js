/**
 * Lists API routes that are missing from the Swagger spec (and spec paths with no route).
 *   node scripts/check-swagger.js
 */
const fs = require("fs");
const path = require("path");
const spec = require("../src/docs/openapi");

const root = path.join(__dirname, "..");
const app = fs.readFileSync(path.join(root, "hearzapp.js"), "utf8");

// const xroutes = require('./src/routes/File')  +  app.use('/api/v1/x', ..., xroutes)
const files = {};
for (const m of app.matchAll(/const (\w+)\s*=\s*require\(['"]\.\/src\/routes\/([\w.]+)['"]\)/g)) files[m[1]] = m[2];
const mounts = [];
for (const m of app.matchAll(/app\.use\(\s*['"]\/api\/v1([^'"]*)['"]\s*,([^)]*)\)/g)) {
    const v = m[2].split(",").map((s) => s.trim()).pop();
    if (files[v]) mounts.push({ base: m[1], file: files[v] });
}

const routes = [];
for (const { base, file } of mounts) {
    const src = fs.readFileSync(path.join(root, "src/routes", file.endsWith(".js") ? file : `${file}.js`), "utf8")
        .replace(/\/\/.*$/gm, "");
    for (const m of src.matchAll(/router\.(get|post|put|patch|delete)\(\s*['"]([^'"]*)['"]/g)) {
        const variants = m[2].includes("?") ? [m[2].replace(/\/:\w+\?/, ""), m[2].replace("?", "")] : [m[2]];
        for (const r of variants) {
            const p = (base + (r === "/" ? "" : r)).replace(/:(\w+)/g, "{$1}") || "/";
            routes.push(`${m[1].toUpperCase()} ${p}`);
        }
    }
}
const documented = new Set();
for (const [p, ops] of Object.entries(spec.paths)) for (const m of Object.keys(ops)) documented.add(`${m.toUpperCase()} ${p}`);

const missing = routes.filter((r) => !documented.has(r));
const extra = [...documented].filter((r) => !routes.includes(r));
console.log(`${routes.length} routes, ${documented.size} documented operations`);
if (missing.length) console.log("\nMissing from Swagger:\n  " + missing.join("\n  "));
if (extra.length) console.log("\nIn Swagger but no route:\n  " + extra.join("\n  "));
if (!missing.length && !extra.length) console.log("Swagger covers every route.");
process.exit(missing.length || extra.length ? 1 : 0);
