/** Friction X-Ray v2.5 — guarded, idempotent navigation-only patch. */
import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const shellFile = resolve("src/components/cloud-shell.tsx");
const routeFile = resolve("src/app/academic-demo/page.tsx");
const uiFile = resolve("src/components/academic-demo.tsx");
const guardFile = resolve("src/lib/supabase/session-guard.ts");
const backupFile = resolve("docs/backup-v2.5/cloud-shell-before-v2.5.tsx");
const requireFile = (file) => { if (!existsSync(file)) throw new Error(`Missing ${file}. Extract the ZIP inside the project root. Nothing changed.`); };
for (const file of [shellFile, routeFile, uiFile, guardFile]) requireFile(file);
const read = (file) => readFileSync(file, "utf8");
const shell = read(shellFile);
const guard = read(guardFile);
const route = read(routeFile);
const ui = read(uiFile);
const count = (text, needle) => text.split(needle).length - 1;
const assert = (ok, msg) => { if (!ok) throw new Error(`${msg}. Nothing changed.`); };

assert(guard.includes('pathname === "/" || pathname === "/login"') && !guard.includes('pathname === "/academic-demo"'), "Expected protected v2.3+ auth guard");
assert(route.includes('AcademicDemo') && ui.includes('FX_ACADEMIC_V25'), "Expected v2.5 page files");
if (shell.includes("FX_NAV_V25") && shell.includes('["/academic-demo", "Режим защиты", "academic-demo"]')) {
  assert(count(shell, '["/academic-demo",') === 1, "The demo navigation link is duplicated");
  console.log("OK: v2.5 already installed. No files changed.");
  process.exit(0);
}
assert(!shell.includes("FX_NAV_V25") && !shell.includes('["/academic-demo",'), "Partial v2.5 navigation detected");
assert(shell.includes("FX_NAV_V24"), "Expected v2.4 navigation");
const typeNeedle = ' | "workspace" | "management";';
const groupNeedle = '    { title: "СЛУЖЕБНЫЕ ИНСТРУМЕНТЫ", links: [';
const original = '["/workspace", "Моя рабочая область", "workspace"],';
for (const needle of [typeNeedle, groupNeedle, original]) assert(count(shell,needle)===1, `Expected unique anchor: ${needle}`);
const baseHrefs = ["/workspace","/cloud-processes","/dashboard","/cloud-data","/plan-vs-actual","/bottleneck-lab","/scenario-lab","/economic-intelligence","/decision-brief","/cloud-reports","/management","/team","/team-editor","/quality","/cloud-sync","/login"];
for (const href of baseHrefs) assert(count(shell, `["${href}",`) === 1, `Missing or duplicate existing navigation link: ${href}`);
const updated = shell
  .replace(typeNeedle, ' | "workspace" | "management" | "academic-demo";')
  .replace(groupNeedle, '    // FX_NAV_V25 — university demo route, no change to existing access rules.\n    { title: "ЗАЩИТА ПРОЕКТА", links: [\n      ["/academic-demo", "Режим защиты", "academic-demo"],\n    ] },\n' + groupNeedle);
assert(updated!==shell && count(updated, '["/academic-demo",')===1, "Navigation transformation failed");
for (const href of baseHrefs) assert(count(updated, `["${href}",`)===1,`Existing navigation link changed: ${href}`);
if (existsSync(backupFile)) assert(read(backupFile)===shell,"Backup conflict; inspect manually before proceeding");
mkdirSync(dirname(backupFile),{recursive:true});
if (!existsSync(backupFile)) writeFileSync(backupFile,shell,"utf8");
writeFileSync(shellFile,updated,"utf8");
console.log("OK: v2.5 installed. Protected /academic-demo added to navigation; 16 existing links preserved.");
console.log("OK: Backup saved in docs/backup-v2.5. PostgreSQL, RLS, and session guard unchanged.");
