import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.cwd();
const required = [
  "package.json",
  "src/app/login/page.tsx",
  "src/app/login/layout.tsx",
  "src/app/workspace/page.tsx",
  "src/lib/supabase/client.ts",
  "src/components/cloud-shell.tsx",
];
const missing = required.filter((path) => !existsSync(join(root, path)));
if (missing.length) {
  console.error("STOP: Missing required files: " + missing.join(", "));
  console.error("No files were modified.");
  process.exit(1);
}

const layoutText = readFileSync(join(root, "src/app/login/layout.tsx"), "utf8");
if (!layoutText.includes('window.location.replace("/workspace")')) {
  console.error("STOP: v2.5.1 login auto-redirect not detected. No files were modified.");
  process.exit(1);
}
const shellPath = join(root, "src/components/cloud-shell.tsx");
const shell = readFileSync(shellPath, "utf8");
const oldLink = /\[(["'])\/login\1\s*,\s*(["'])Аккаунт и выход\2\s*,\s*(["'])login\3\]/g;
const newLink = '["/logout", "Выйти из системы", "logout"]';
const oldMatches = [...shell.matchAll(oldLink)];
const alreadyUpdated = shell.includes(newLink);
if ((oldMatches.length !== 1 || alreadyUpdated) && !(oldMatches.length === 0 && alreadyUpdated)) {
  console.error("STOP: Login navigation does not match the expected v2.4/v2.5 layout. No files were modified.");
  process.exit(1);
}

const template = resolve(fileURLToPath(new URL("../templates/v2.5.2-logout-page.tsx", import.meta.url)));
const logoutPath = join(root, "src/app/logout/page.tsx");
const logoutText = readFileSync(template, "utf8");
if (existsSync(logoutPath) && readFileSync(logoutPath, "utf8") !== logoutText) {
  console.error("STOP: Existing src/app/logout/page.tsx is different. No files were modified.");
  process.exit(1);
}
if (oldMatches.length === 0 && alreadyUpdated && existsSync(logoutPath)) {
  console.log("OK: v2.5.2 logout already installed; nothing changed.");
  process.exit(0);
}

// All checks above are read-only. From here on, keep a local backup before edits.
const backupDir = join(root, "docs/backup-v2.5.2");
mkdirSync(backupDir, { recursive: true });
const backupPath = join(backupDir, "cloud-shell-before-logout.tsx");
if (oldMatches.length === 1) {
  if (existsSync(backupPath) && readFileSync(backupPath, "utf8") !== shell) {
    console.error("STOP: Backup location contains a different file. No project sources modified.");
    process.exit(1);
  }
  if (!existsSync(backupPath)) writeFileSync(backupPath, shell, { flag: "wx" });
}
mkdirSync(join(root, "src/app/logout"), { recursive: true });
if (!existsSync(logoutPath)) writeFileSync(logoutPath, logoutText, { flag: "wx" });
if (oldMatches.length === 1) writeFileSync(shellPath, shell.replace(oldLink, newLink));
console.log("OK: Added /logout, wired sidebar sign-out, preserved /login -> /workspace behavior.");
console.log("OK: Original navigation backed up in docs/backup-v2.5.2.");
console.log("OK: Supabase tables, RLS policies, and existing analytics routes unchanged.");
