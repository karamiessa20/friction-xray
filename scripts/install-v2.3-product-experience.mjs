/** Friction X-Ray v2.3 — conservative upgrade, preserve original dashboard and SSR security. */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";

const path = name => resolve(name);
const read = name => readFileSync(path(name), "utf8");
const rootFile = "src/app/page.tsx";
const dashboardFile = "src/app/dashboard/page.tsx";
const shellFile = "src/components/cloud-shell.tsx";
const guardFile = "src/lib/supabase/session-guard.ts";
const proxyFile = "src/proxy.ts";
const assets = ["src/components/public-landing.tsx", "src/components/user-workspace.tsx", "src/app/workspace/page.tsx"];
for (const name of [rootFile, shellFile, guardFile, proxyFile, ...assets]) {
  if (!existsSync(path(name))) throw new Error(`Missing: ${name}. Open C:\\Users\\karam\\Desktop\\friction-xray and extract v2.3 ZIP first. Nothing changed.`);
}
const oldRoot = read(rootFile);
const shell = read(shellFile);
const guard = read(guardFile);
const proxy = read(proxyFile);
const newRoot = 'import PublicLanding from "@/components/public-landing";\n\nexport default function HomePage() {\n  return <PublicLanding />;\n}\n';
const oldNav = '["/", "Панель управления", "dashboard"],';
const newNav = '["/workspace", "Моя рабочая область", "workspace"],\n    ["/dashboard", "Панель управления", "dashboard"],';
const oldType = '| "economic-intelligence";';
const newType = '| "economic-intelligence" | "workspace";';
const oldPublic = 'const isPublic = pathname === "/login" || pathname === "/auth/callback";';
const newPublic = 'const isPublic = pathname === "/" || pathname === "/login" || pathname === "/auth/callback";';

// Idempotent: an already-completed install must be a no-op.
if (oldRoot === newRoot && shell.includes(newNav) && shell.includes(newType) && guard.includes(newPublic) && existsSync(path(dashboardFile))) {
  console.log("OK: v2.3 already installed. No files changed.");
  process.exit(0);
}

// Preflight ALL conditions before writing anything.
if (existsSync(path(dashboardFile))) throw new Error("/dashboard already exists. Nothing changed; check before overwriting the original dashboard.");
if (!oldRoot.includes('CloudWorkspace') || !oldRoot.includes('mode="dashboard"') || /from\s+["']\.\.?\//.test(oldRoot)) {
  throw new Error("The existing root page differs from the verified dashboard. Nothing changed. Share src/app/page.tsx for safe migration.");
}
if (shell.split(oldNav).length !== 2 || shell.split(oldType).length !== 2) {
  throw new Error("Sidebar structure differs from v2.2. Nothing changed. Share src/components/cloud-shell.tsx for safe migration.");
}
if (guard.split(oldPublic).length !== 2 || !proxy.includes('updateSessionAndGuard')) {
  throw new Error("SSR access guard differs from the verified v1.4 structure. Nothing changed. Review src/lib/supabase/session-guard.ts and src/proxy.ts first.");
}

const nextShell = shell.replace(oldNav, newNav).replace(oldType, newType);
const nextGuard = guard.replace(oldPublic, newPublic);
if (!nextShell.includes(newNav) || !nextShell.includes(newType) || !nextGuard.includes(newPublic)) throw new Error("Internal patch validation failed. Nothing changed.");

const backups = [
  ["docs/backup-v2.3/page-before-public-landing.tsx", oldRoot],
  ["docs/backup-v2.3/cloud-shell-before-v2.3.tsx", shell],
  ["docs/backup-v2.3/session-guard-before-v2.3.ts", guard],
];
for (const [name, data] of backups) {
  mkdirSync(dirname(path(name)), { recursive: true });
  if (existsSync(path(name)) && read(name) !== data) throw new Error(`Backup conflict: ${name}. Nothing changed.`);
}
for (const [name, data] of backups) if (!existsSync(path(name))) writeFileSync(path(name), data, "utf8");
mkdirSync(dirname(path(dashboardFile)), { recursive: true });
writeFileSync(path(dashboardFile), oldRoot, { encoding: "utf8", flag: "wx" });
writeFileSync(path(shellFile), nextShell, "utf8");
writeFileSync(path(guardFile), nextGuard, "utf8");
writeFileSync(path(rootFile), newRoot, "utf8");
console.log("OK: v2.3 installed. Public /, private /workspace, preserved dashboard /dashboard.");
console.log("OK: Original dashboard and authorization guard backed up in docs/backup-v2.3.");
console.log("NEXT: node tests/verify-v2.3.mjs ; npx.cmd tsc --noEmit ; npm.cmd run build");
