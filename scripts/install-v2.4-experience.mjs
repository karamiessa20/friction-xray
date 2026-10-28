/** Friction X-Ray v2.4: conservative UI patch. No database migrations or permissions changes. */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const shellPath = "src/components/cloud-shell.tsx";
const workspacePath = "src/components/user-workspace.tsx";
const managementPath = "src/app/management/page.tsx";
const managementComponent = "src/components/management-center.tsx";
const rootPath = "src/app/page.tsx";
const guardPath = "src/lib/supabase/session-guard.ts";
const abs = name => resolve(name);
const read = name => readFileSync(abs(name), "utf8");
const assert = (condition, message) => { if (!condition) throw new Error(`${message} Nothing changed.`); };
const count = (haystack, needle) => haystack.split(needle).length - 1;
for (const path of [shellPath, workspacePath, managementPath, managementComponent, rootPath, guardPath]) {
  assert(existsSync(abs(path)), `Missing ${path}. Extract v2.4 ZIP into the original friction-xray folder.`);
}
const shell = read(shellPath);
const workspace = read(workspacePath);
const root = read(rootPath);
const guard = read(guardPath);
assert(root.includes("PublicLanding") && guard.includes('pathname === "/" || pathname === "/login"'), "Expected the tested v2.3 public landing and session guard.");

// An already completed installation is a no-op.
if (shell.includes("FX_NAV_V24") && shell.includes('"management"') && workspace.includes("FX_WORKSPACE_V24")) {
  console.log("OK: v2.4 already installed. No files changed.");
  process.exit(0);
}
assert(!shell.includes("FX_NAV_V24") && !workspace.includes("FX_WORKSPACE_V24"), "Partial v2.4 installation detected. Please inspect the backup before proceeding.");
const oldType = '| "economic-intelligence" | "workspace";';
assert(count(shell, oldType) === 1, "CloudShell active type differs from v2.3.");
const navStart = '  const nav = [';
const navEnd = '  ] as const;\n  return (';
const navOpen = '          <nav className="mt-8 flex flex-wrap gap-1 text-sm lg:mt-12 lg:flex-col" aria-label="Навигация по проекту">';
const navClose = '          </nav>';
assert(count(shell, navStart) === 1 && count(shell, navEnd) === 1 && count(shell, navOpen) === 1 && count(shell, navClose) === 1, "CloudShell navigation structure differs from tested v2.3.");
const navBegin = shell.indexOf(navStart);
const navFinish = shell.indexOf(navEnd, navBegin) + '  ] as const;'.length;
const oldNavText = shell.slice(navBegin, navFinish);
const expectedLinks = ["/workspace","/dashboard","/cloud-processes","/cloud-data","/cloud-reports","/quality","/team","/team-editor","/scenario-lab","/bottleneck-lab","/plan-vs-actual","/decision-brief","/economic-intelligence","/cloud-sync","/login"];
for (const href of expectedLinks) assert(count(oldNavText, `["${href}",`) === 1, `Existing navigation link ${href} missing or duplicated.`);
assert(count(oldNavText, '["/') === expectedLinks.length, "Unexpected additional links in old sidebar; manual review required.");

const groupCode = `  // FX_NAV_V24 — grouped, presentation-only navigation; routes remain protected by SSR and RLS.\n  const navGroups = [\n    { title: "РАБОЧАЯ ОБЛАСТЬ", links: [\n      ["/workspace", "Моя рабочая область", "workspace"],\n      ["/cloud-processes", "Мои процессы", "builder"],\n      ["/dashboard", "Панель показателей", "dashboard"],\n    ] },\n    { title: "АНАЛИТИКА И ЭКОНОМИКА", links: [\n      ["/cloud-data", "Журналы CSV", "data"],\n      ["/plan-vs-actual", "План и факт", "plan-vs-actual"],\n      ["/bottleneck-lab", "Диагностика задержек", "bottleneck-lab"],\n      ["/scenario-lab", "Сценарии улучшений", "scenario-lab"],\n      ["/economic-intelligence", "Экономический эффект", "economic-intelligence"],\n      ["/decision-brief", "Единый отчёт", "decision-brief"],\n      ["/cloud-reports", "Отчёты", "reports"],\n    ] },\n    { title: "КОМАНДА И ДОСТУП", links: [\n      ["/management", "Управление процессами", "management"],\n      ["/team", "Командное обсуждение", "team"],\n      ["/team-editor", "Редактирование и роли", "team-editor"],\n    ] },\n    { title: "СЛУЖЕБНЫЕ ИНСТРУМЕНТЫ", links: [\n      ["/quality", "Аудит качества", "quality"],\n      ["/cloud-sync", "Перенос из браузера", "migration"],\n      ["/login", "Аккаунт и выход", "login"],\n    ] },\n  ] as const;`;
const groupedNav = `          <nav className="mt-6 space-y-5 text-sm lg:mt-10" aria-label="Навигация по проекту">\n            {navGroups.map(group => (\n              <section key={group.title}>\n                <h2 className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.14em] text-slate-500">{group.title}</h2>\n                <div className="flex flex-wrap gap-1 lg:flex-col">\n                  {group.links.map(([href, text, id]) => (\n                    <Link key={href} href={href} aria-current={active === id ? "page" : undefined}\n                      className={\`rounded-lg px-3 py-2.5 transition \${active === id ? "border border-cyan-400/25 bg-cyan-400/10 font-semibold text-cyan-200" : "text-slate-400 hover:bg-white/10 hover:text-white"}\`}>{text}</Link>\n                  ))}\n                </div>\n              </section>\n            ))}\n          </nav>`;
const oldNavBlockStart = shell.indexOf(navOpen);
const oldNavBlockEnd = shell.indexOf(navClose, oldNavBlockStart) + navClose.length;
const nextShell = shell
  .replace(oldType, '| "economic-intelligence" | "workspace" | "management";')
  .replace(oldNavText, groupCode)
  .replace(shell.slice(oldNavBlockStart, oldNavBlockEnd), groupedNav)
  .replace('v1.3 · PostgreSQL · Supabase Auth · источники данных разделены', 'v2.4 · Учебная версия · Доступ по ролям процесса');

const workspaceNeedle = '    <section className="mb-8 mt-10"><h2 className="text-xl font-bold">Инструменты аналитика</h2>';
assert(count(workspace, workspaceNeedle) === 1, "UserWorkspace layout differs from tested v2.3.");
const managementCallout = `    {/* FX_WORKSPACE_V24 — separate team/ownership access from the analyst route. */}\n    <section className="mt-8 rounded-2xl border border-white/10 bg-[#111b2d] p-5 sm:p-6">\n      <p className="text-xs font-bold uppercase tracking-[.12em] text-cyan-300">КОМАНДА И ПРАВА</p>\n      <h2 className="mt-3 text-xl font-bold">Мои роли и доступы</h2>\n      <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-400">Проверьте, какими процессами вы владеете, какие доступны вам как редактору или наблюдателю, и переходите к управлению доступом только для собственных процессов.</p>\n      <Link href="/management" className="mt-4 inline-block rounded-xl border border-cyan-400/30 px-5 py-3 text-sm font-bold text-cyan-200 hover:bg-cyan-400/10">Открыть центр доступа ↗</Link>\n    </section>\n`;
const nextWorkspace = workspace.replace(workspaceNeedle, managementCallout + workspaceNeedle);
for (const href of [...expectedLinks, "/management"]) {
  assert(count(nextShell, `["${href}",`) === 1, `Navigation patch invalid for ${href}.`);
}
assert(nextShell.includes("FX_NAV_V24") && nextWorkspace.includes("FX_WORKSPACE_V24"), "Internal replacement failed.");
assert(!/\.from\s*\(|\.insert\s*\(|\.update\s*\(|\.delete\s*\(/.test(read(managementComponent)), "ManagementCenter should be read-only; direct database mutations detected.");

const backups = [
  ["docs/backup-v2.4/cloud-shell-before-v2.4.tsx", shell],
  ["docs/backup-v2.4/user-workspace-before-v2.4.tsx", workspace],
];
for (const [name, content] of backups) {
  if (existsSync(abs(name))) assert(read(name) === content, `Backup conflict: ${name}.`);
}
for (const [name, content] of backups) {
  mkdirSync(dirname(abs(name)), { recursive: true });
  if (!existsSync(abs(name))) writeFileSync(abs(name), content, "utf8");
}
writeFileSync(abs(shellPath), nextShell, "utf8");
writeFileSync(abs(workspacePath), nextWorkspace, "utf8");
console.log("OK: v2.4 installed. Navigation grouped, /management linked, existing routes preserved.");
console.log("OK: Backups saved in docs/backup-v2.4; PostgreSQL and RLS were not changed.");
