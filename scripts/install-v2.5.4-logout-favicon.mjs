import { existsSync, readFileSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.cwd();
const release = fileURLToPath(new URL("..", import.meta.url));
const file = (path) => join(root, path);
const template = (path) => join(release, path);
const mustExist = ["package.json", "src/components/public-landing.tsx", "src/app/logout/page.tsx", "src/app/login/layout.tsx", "src/app/layout.tsx", "src/lib/supabase/client.ts"];
const absent = mustExist.filter((x) => !existsSync(file(x)));
if (absent.length) { console.error("STOP: Missing required files: " + absent.join(", ")); process.exit(1); }
const landingPath = file("src/components/public-landing.tsx");
const original = readFileSync(landingPath, "utf8");
const importLine = 'import PublicSessionLinks from "./public-session-links";';
const newHeader = '<PublicSessionLinks placement="header" />';
const newFooter = '<PublicSessionLinks placement="footer" />';
const beforeHeader = `<div className="flex flex-wrap gap-2">\n            <Link href="/login" className="rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold transition hover:bg-white/10">Войти</Link>\n            <Link href="/workspace" className="rounded-xl bg-cyan-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-cyan-300">Рабочая область <span aria-hidden="true">↗</span></Link>\n          </div>`;
const beforeFooter = '<Link href="/login" className="rounded-xl border border-white/25 px-6 py-3 text-sm font-semibold hover:bg-white/10">Войти в аккаунт</Link>';
const alreadyPatched = original.includes(importLine) && original.includes(newHeader) && original.includes(newFooter);
if (!alreadyPatched && !(original.includes(beforeHeader) && original.includes(beforeFooter) && original.includes('import Link from "next/link";'))) {
  console.error("STOP: Public landing differs from the verified v2.3 layout. No files modified.");
  console.error("Send src/components/public-landing.tsx (without secrets) to adapt the patch.");
  process.exit(1);
}
let updated = original;
if (!alreadyPatched) {
  updated = original.replace('import Link from "next/link";', 'import Link from "next/link";\n' + importLine)
    .replace(beforeHeader, newHeader).replace(beforeFooter, newFooter);
}
const checkCount = (x, token) => x.split(token).length - 1;
if (checkCount(updated, importLine) !== 1 || checkCount(updated, newHeader) !== 1 || checkCount(updated, newFooter) !== 1) {
  console.error("STOP: Navigation replacement failed validation. No files modified."); process.exit(1);
}
// The login must still redirect to the requested homepage; logout must remain independent.
const login = readFileSync(file("src/app/login/layout.tsx"), "utf8");
const logout = readFileSync(file("src/app/logout/page.tsx"), "utf8");
if (!login.includes('window.location.replace("/")') || !logout.includes('supabase.auth.signOut({ scope: "local" })')) {
  console.error("STOP: Expected v2.5.3 login / v2.5.2 logout flow not found. No files modified."); process.exit(1);
}
// Avoid conflicts with custom alternative file-convention icons.
const conflicting = ["src/app/icon.svg", "src/app/icon.tsx", "src/app/icon.ts", "src/app/icon.jpg", "src/app/icon.jpeg", "src/app/icon.ico", "src/app/icon1.png", "src/app/favicon.png"].filter((p) => existsSync(file(p)));
if (conflicting.length) { console.error("STOP: Other application icon files detected: " + conflicting.join(", ") + ". No files modified."); process.exit(1); }
const assets = [
 ["assets/favicon.ico","src/app/favicon.ico"],
 ["assets/friction-xray-icon.png","src/app/icon.png"],
 ["assets/apple-icon.png","src/app/apple-icon.png"],
];
const compDest = "src/components/public-session-links.tsx";
const compContent = readFileSync(template(compDest));
if (existsSync(file(compDest)) && !readFileSync(file(compDest)).equals(compContent)) {
 console.error("STOP: Existing PublicSessionLinks component differs. No files modified."); process.exit(1);
}
const backDir = file("docs/backup-v2.5.4");
const mutable = [
 ["src/components/public-landing.tsx","public-landing-before-v2.5.4.tsx"],
 ...assets.map(([,dest])=>[dest, dest.split('/').at(-1) + ".before-v2.5.4"]),
];
// Refuse preexisting DIFFERENT backup content, to avoid accidental overwrites.
for (const [src, backup] of mutable) {
  const bk=join(backDir,backup);
  if (existsSync(file(src)) && existsSync(bk) && !readFileSync(file(src)).equals(readFileSync(bk))) {
    // Rerun of an already successful install is okay; backups will naturally differ.
    const asset=assets.find(([,dest])=>dest===src);
    const currentIsInstalled = src === "src/components/public-landing.tsx" ? alreadyPatched : Boolean(asset && readFileSync(file(src)).equals(readFileSync(template(asset[0]))));
    if (!currentIsInstalled) {console.error("STOP: Existing backup conflict: " + bk); process.exit(1);}
  }
}
// Preflight succeeded. Back up original files before touching project sources.
mkdirSync(backDir,{recursive:true});
for (const [src, backup] of mutable) {
  if (existsSync(file(src))) {
    const bk=join(backDir,backup);
    if (!existsSync(bk)) copyFileSync(file(src),bk);
  }
}
if (!existsSync(file(compDest))) { mkdirSync(dirname(file(compDest)),{recursive:true}); writeFileSync(file(compDest),compContent,{flag:'wx'}); }
if (updated !== original) writeFileSync(landingPath,updated,"utf8");
for (const [src,dest] of assets) {
 mkdirSync(dirname(file(dest)),{recursive:true});
 if (!existsSync(file(dest)) || !readFileSync(file(dest)).equals(readFileSync(template(src)))) copyFileSync(template(src),file(dest));
}
console.log("OK: v2.5.4 installed: homepage now shows account-aware login/logout, branded FX favicon.");
console.log("OK: Existing /logout and /login flow, Supabase, RLS, and private pages unchanged.");
console.log("OK: Previous landing and app icons backed up in docs/backup-v2.5.4.");
