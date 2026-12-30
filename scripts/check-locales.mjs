// Fails if any locale file is missing keys (or has extra keys) compared to en.json.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const dir = path.resolve("src/locales");
const flatten = (obj, prefix = "") =>
  Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );

const base = new Set(flatten(JSON.parse(readFileSync(path.join(dir, "en.json"), "utf8"))));
let failed = false;
for (const file of readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "en.json")) {
  const keys = new Set(flatten(JSON.parse(readFileSync(path.join(dir, file), "utf8"))));
  const missing = [...base].filter((k) => !keys.has(k));
  const extra = [...keys].filter((k) => !base.has(k));
  if (missing.length || extra.length) {
    failed = true;
    console.error(`${file}:`);
    missing.forEach((k) => console.error(`  missing: ${k}`));
    extra.forEach((k) => console.error(`  extra:   ${k}`));
  } else {
    console.log(`${file}: OK (${keys.size} keys)`);
  }
}
process.exit(failed ? 1 : 0);
