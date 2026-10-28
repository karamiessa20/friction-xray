import Link from "next/link";
import type { ReactNode } from "react";

export function CloudShell({ title, eyebrow, description, active, children, actions }: {
  title: string;
  eyebrow: string;
  description: string;
  active: "dashboard" | "data" | "reports" | "quality" | "team" | "team-editor" | "scenario-lab" | "bottleneck-lab" | "plan-vs-actual" | "decision-brief" | "economic-intelligence" | "workspace" | "management" | "academic-demo";
  children: ReactNode;
  actions?: ReactNode;
}) {
  // FX_NAV_V24 — grouped, presentation-only navigation; routes remain protected by SSR and RLS.
  const navGroups = [
    { title: "РАБОЧАЯ ОБЛАСТЬ", links: [
      ["/workspace", "Моя рабочая область", "workspace"],
      ["/cloud-processes", "Мои процессы", "builder"],
      ["/dashboard", "Панель показателей", "dashboard"],
    ] },
    { title: "АНАЛИТИКА И ЭКОНОМИКА", links: [
      ["/cloud-data", "Журналы CSV", "data"],
      ["/plan-vs-actual", "План и факт", "plan-vs-actual"],
      ["/bottleneck-lab", "Диагностика задержек", "bottleneck-lab"],
      ["/scenario-lab", "Сценарии улучшений", "scenario-lab"],
      ["/economic-intelligence", "Экономический эффект", "economic-intelligence"],
      ["/decision-brief", "Единый отчёт", "decision-brief"],
      ["/cloud-reports", "Отчёты", "reports"],
    ] },
    { title: "КОМАНДА И ДОСТУП", links: [
      ["/management", "Управление процессами", "management"],
      ["/team", "Командное обсуждение", "team"],
      ["/team-editor", "Редактирование и роли", "team-editor"],
    ] },
    // FX_NAV_V25 — university demo route, no change to existing access rules.
    { title: "ЗАЩИТА ПРОЕКТА", links: [
      ["/academic-demo", "Режим защиты", "academic-demo"],
    ] },
    { title: "СЛУЖЕБНЫЕ ИНСТРУМЕНТЫ", links: [
      ["/quality", "Аудит качества", "quality"],
      ["/cloud-sync", "Перенос из браузера", "migration"],
      ["/logout", "Выйти из системы", "logout"],
    ] },
  ] as const;
  return (
    <main className="min-h-screen bg-[#080d18] text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-[1600px] flex-col lg:flex-row">
        <aside className="shrink-0 border-b border-white/10 bg-[#0d1423] p-5 lg:w-64 lg:border-b-0 lg:border-r lg:p-7 print:hidden">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-400 font-black text-slate-950">FX</span>
            <span className="font-bold tracking-wide">FRICTION <span className="text-cyan-300">X-RAY</span></span>
          </Link>
          <nav className="mt-6 space-y-5 text-sm lg:mt-10" aria-label="Навигация по проекту">
            {navGroups.map(group => (
              <section key={group.title}>
                <h2 className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.14em] text-slate-500">{group.title}</h2>
                <div className="flex flex-wrap gap-1 lg:flex-col">
                  {group.links.map(([href, text, id]) => (
                    <Link key={href} href={href} aria-current={active === id ? "page" : undefined}
                      className={`rounded-lg px-3 py-2.5 transition ${active === id ? "border border-cyan-400/25 bg-cyan-400/10 font-semibold text-cyan-200" : "text-slate-400 hover:bg-white/10 hover:text-white"}`}>{text}</Link>
                  ))}
                </div>
              </section>
            ))}
          </nav>
          <p className="mt-12 text-xs leading-5 text-slate-500">v1.5 · PostgreSQL · Supabase Auth · источники данных разделены</p>
        </aside>
        <div className="min-w-0 flex-1 p-5 md:p-9">
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-7 print:pb-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-400">{eyebrow}</p>
              <h1 className="mt-2 text-3xl font-bold md:text-4xl">{title}</h1>
              <p className="mt-2 text-sm text-slate-400">{description}</p>
            </div>
            <div className="flex flex-wrap gap-2 print:hidden">{actions}</div>
          </header>
          {children}
          <footer className="mt-9 border-t border-white/10 pt-5 text-center text-xs text-slate-500 print:hidden">Friction X-Ray · университетский ИТ-проект · демо без персональных данных</footer>
        </div>
      </div>
    </main>
  );
}
