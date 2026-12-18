/* সব JS ফাইলের সিনট্যাক্স যাচাই — ক্রস-প্ল্যাটফর্ম (find|xargs ছাড়া)।
   চালানো: node test/check.mjs   (npm run check) */
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKIP = new Set(["node_modules", ".git", "dist", "fonts", "icons"]);

/** @param {string} dir @returns {string[]} */
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (p.endsWith(".js")) out.push(p);
  }
  return out;
}

const files = walk(ROOT).sort();
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
  if (r.status !== 0) {
    failed++;
    console.error(`FAIL ${relative(ROOT, f)}\n${r.stderr || r.stdout}`);
  }
}
console.log(
  failed ? `SYNTAX FAILED (${failed})` : `SYNTAX OK — ${files.length} ফাইল`,
);
process.exit(failed ? 1 : 0);
