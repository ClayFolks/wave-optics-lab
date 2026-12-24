// Made by Farbod Yekta.
// Copies canonical JSON data into web/data and mobile/data.
import { copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const dir of ["web/data", "mobile/data"]) {
  mkdirSync(path.join(root, dir), { recursive: true });
  for (const f of ["presets.json", "materials.json"]) copyFileSync(path.join(root, "data", f), path.join(root, dir, f));
}
console.log("Synced data/ to web/data and mobile/data");
