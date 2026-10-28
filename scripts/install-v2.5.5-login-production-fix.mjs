import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

const root = process.cwd();
const target = join(root, "src/app/login/layout.tsx");
const replacement = join(root, "templates/v2.5.5-login-layout.tsx");
const backupDir = join(root, "docs/backup-v2.5.5");
const backup = join(backupDir, "login-layout-before-v2.5.5.tsx");
const expectedSha = "b51796758f59e3d0f152f7183ed1f0d133b200432f48852b9f579bad13a33c5f";
const sha = (s) => createHash("sha256").update(s).digest("hex");
const normal = (s) => s.replace(/\r\n/g, "\n");
if (!existsSync(target) || !existsSync(replacement)) {
  console.error("STOP: Missing login layout or update template. Use the original friction-xray project and extract the ZIP first.");
  process.exit(1);
}
const original = readFileSync(target, "utf8");
const updated = readFileSync(replacement, "utf8");
if (normal(original) === normal(updated)) {
  console.log("OK: v2.5.5 already installed. No changes made.");
  process.exit(0);
}
if (sha(normal(original)) !== expectedSha) {
  console.error("STOP: Login layout differs from the expected v2.5.3/v2.5.4 version.");
  console.error("No files were modified. Send the content of src/app/login/layout.tsx, excluding any secrets.");
  process.exit(1);
}
if (existsSync(backup) && normal(readFileSync(backup, "utf8")) !== normal(original)) {
  console.error("STOP: An existing backup contains different data. No files modified.");
  process.exit(1);
}
mkdirSync(backupDir, { recursive: true });
if (!existsSync(backup)) writeFileSync(backup, original, { flag: "wx" });
writeFileSync(target, updated);
console.log("OK: v2.5.5 installed — login automatically opens / on local and production when a browser session exists.");
console.log("OK: Backup saved to docs/backup-v2.5.5; logout, RLS, Supabase, and root layout untouched.");
