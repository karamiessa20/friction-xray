import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";

const path = resolve("src/components/cloud-shell.tsx");
if (!existsSync(path)) throw new Error("Open the original friction-xray folder: cloud-shell.tsx not found.");
const original = readFileSync(path, "utf8");
const navEntry = '["/bottleneck-lab", "Диагностика узких мест", "bottleneck-lab"]';
const navAnchor = '["/scenario-lab", "Лаборатория сценариев", "scenario-lab"],';
const activeAnchor = '| "scenario-lab";';
const newActive = '| "scenario-lab" | "bottleneck-lab";';

if (original.includes(navEntry) && original.includes(newActive)) {
  console.log("OK: Navigation is already installed. No changes made.");
  process.exit(0);
}
if (original.includes(navEntry) || original.includes('"bottleneck-lab"')) {
  throw new Error("Partial or conflicting navigation detected; no changes made. Send the error for review.");
}
if (original.split(navAnchor).length !== 2 || original.split(activeAnchor).length !== 2) {
  throw new Error("Navigation structure differs from v1.5; no changes made. Do not overwrite cloud-shell.tsx.");
}
const updated = original
  .replace(navAnchor, navAnchor + "\n    " + navEntry + ",")
  .replace(activeAnchor, newActive);
if (!updated.includes(navEntry) || !updated.includes(newActive)) {
  throw new Error("Internal validation failed; no changes made.");
}
const backup = resolve("docs/backup-v1.7/cloud-shell-before-v1.7.tsx");
mkdirSync(dirname(backup), { recursive: true });
if (!existsSync(backup)) writeFileSync(backup, original, "utf8");
writeFileSync(path, updated, "utf8");
console.log("OK: Added /bottleneck-lab navigation. Backup: docs/backup-v1.7/cloud-shell-before-v1.7.tsx");
