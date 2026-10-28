/** Friction X-Ray v2.4 acceptance checks. Run AFTER installing. */
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";

let tests = 0;
const check = (value, message) => { assert.ok(value, message); tests++; };
const get = path => readFileSync(resolve(path), "utf8");
const shell = get("src/components/cloud-shell.tsx");
const workspace = get("src/components/user-workspace.tsx");
const manager = get("src/components/management-center.tsx");
const route = get("src/app/management/page.tsx");
const guard = get("src/lib/supabase/session-guard.ts");
const installer = get("scripts/install-v2.4-experience.mjs");
const links = ["/workspace","/dashboard","/cloud-processes","/cloud-data","/cloud-reports","/quality","/team","/team-editor","/scenario-lab","/bottleneck-lab","/plan-vs-actual","/decision-brief","/economic-intelligence","/cloud-sync","/login","/management"];
check(shell.includes("FX_NAV_V24"), "Navigation patch marker exists");
check(shell.includes('active === id ? "page"'), "Active links retain aria-current");
check(shell.includes('| "management";'), "CloudShell accepts new route as active");
for (const path of links) check(shell.split(`["${path}",`).length === 2, `Sidebar preserves ${path} exactly once`);
for (const heading of ["РАБОЧАЯ ОБЛАСТЬ","АНАЛИТИКА И ЭКОНОМИКА","КОМАНДА И ДОСТУП","СЛУЖЕБНЫЕ ИНСТРУМЕНТЫ"]) check(shell.includes(heading), `Group ${heading}`);
check(shell.includes("navGroups.map"), "Grouped navigation renders");
check(workspace.includes("FX_WORKSPACE_V24"), "Workspace updated");
check(workspace.includes('href="/management"'), "Workspace links to management");
check(workspace.includes('listCloudProcesses(supabase)'), "Workspace still loads actual accessible processes");
check(workspace.includes('href="/decision-brief"'), "Workspace keeps analytics link");
check(route.includes("ManagementCenter"), "New management route exports component");
check(manager.startsWith('"use client"'), "Management module is client component");
check(manager.includes("getEditTargets(client)"), "Management relies on real accessible roles");
check(manager.includes("listMembers(client, selectedOwned)"), "Members loaded for selected owned process");
check(manager.includes('row.role === "owner"'), "Owners derived from real process role");
check(manager.includes('row.role !== "owner"'), "Invited roles separated");
check(manager.includes('row.role === "editor"'), "Editor access counted separately");
check(manager.includes('row.role === "viewer"'), "Viewer access counted separately");
check(manager.includes('roleLabels[row.access_role]'), "Members role displayed");
check(manager.includes('selectedOwned') && manager.includes('owned.map'), "Owner-only membership section");
check(manager.includes('href="/team"') && manager.includes('href="/team-editor"'), "Original verified collaboration routes retained");
check(manager.includes("нет глобальной роли администратора") || manager.includes("нет глобальной роли администратора".toUpperCase()), "Not falsely representing SaaS global admin");
check(!/\.from\s*\(|\.insert\s*\(|\.upsert\s*\(|\.update\s*\(|\.delete\s*\(|\.rpc\s*\(/.test(manager), "Management contains no direct database writes");
check(!/service_role|sb_secret_|SUPABASE_SERVICE_ROLE/.test(manager), "No privileged server credentials in client code");
check(guard.includes('pathname === "/" || pathname === "/login"'), "Root remains public");
check(guard.includes("!authorized && !isPublic"), "Other routes remain SSR protected");
check(!guard.includes('pathname === "/management"'), "Management is not public");
check(installer.includes("Nothing changed"), "Preflight refuses unexpected changes");
check(installer.includes("backup-v2.4"), "Installer backs up original code");
for (const f of ["docs/29-v2.4-install-ar.md","docs/30-v2.4-academic-demo-ru.md","docs/31-v2.4-security-ar.md"]) check(existsSync(resolve(f)), `Guide exists: ${f}`);
const shellBefore = readFileSync(resolve("src/components/cloud-shell.tsx"), "utf8");
const workBefore = readFileSync(resolve("src/components/user-workspace.tsx"), "utf8");
const rerun = execFileSync(process.execPath,["scripts/install-v2.4-experience.mjs"],{encoding:"utf8"});
check(rerun.includes("already installed"), "Installer is idempotent");
check(readFileSync(resolve("src/components/cloud-shell.tsx"), "utf8") === shellBefore, "Repeated install doesn't edit nav");
check(readFileSync(resolve("src/components/user-workspace.tsx"), "utf8") === workBefore, "Repeated install doesn't edit workspace");
// A mismatched file must be rejected BEFORE any changes.
const temp = mkdtempSync(join(tmpdir(), "fx-v24-preflight-"));
try {
  const fixtures = ["src/components/cloud-shell.tsx","src/components/user-workspace.tsx","src/components/management-center.tsx","src/app/management/page.tsx","src/app/page.tsx","src/lib/supabase/session-guard.ts","scripts/install-v2.4-experience.mjs"];
  for (const file of fixtures) {
    mkdirSync(dirname(join(temp,file)), {recursive:true});
    const original = file === "src/components/cloud-shell.tsx" ? "Unexpected custom shell" : get(file);
    writeFileSync(join(temp,file), original);
  }
  const result = await import("node:child_process").then(({spawnSync})=> spawnSync(process.execPath,["scripts/install-v2.4-experience.mjs"],{cwd:temp,encoding:"utf8"}));
  check(result.status !== 0, "Mismatched shell rejected");
  check(readFileSync(join(temp,"src/components/cloud-shell.tsx"),"utf8") === "Unexpected custom shell", "Failure never touches unexpected shell");
  check(!existsSync(join(temp,"docs/backup-v2.4")), "No backup or mutations after preflight rejection");
} finally { rmSync(temp,{force:true,recursive:true}); }
console.log(`All ${tests} v2.4 checks passed.`);
