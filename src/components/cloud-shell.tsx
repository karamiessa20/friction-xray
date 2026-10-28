import Link from "next/link";
import type { ReactNode } from "react";

export function CloudShell({ title, eyebrow, description, active, children, actions }: {
  title: string;
  eyebrow: string;
  description: string;
  active: "dashboard" | "data" | "reports" | "quality" | "team" | "team-editor" | "scenario-lab" | "bottleneck-lab" | "plan-vs-actual" | "decision-brief" | "economic-intelligence" | "workspace";
  children: ReactNode;
  actions?: ReactNode;
}) {
  const nav = [
    ["/workspace", "Моя рабочая область", "workspace"],
    ["/dashboard", "Панель управления", "dashboard"],
    ["/cloud-processes", "Конструктор процессов", "builder"],
    ["/cloud-data", "Центр данных CSV", "data"],
    ["/cloud-reports", "Экономика и отчёты", "reports"],
    ["/quality", "Аудит качества / защита", "quality"],
    ["/team", "Командная работа", "team"],
    ["/team-editor", "Редактор команды", "team-editor"],
    ["/scenario-lab", "Лаборатория сценариев", "scenario-lab"],
    ["/bottleneck-lab", "Диагностика узких мест", "bottleneck-lab"],
    ["/plan-vs-actual", "План vs CSV", "plan-vs-actual"],
    ["/decision-brief", "Аналитическая записка", "decision-brief"],
    ["/economic-intelligence", "Экономический эффект", "economic-intelligence"],
    ["/cloud-sync", "Перенос из браузера", "migration"],
    ["/login", "Аккаунт / выход", "login"],
  ] as const;
  return (
    <main className="min-h-screen bg-[#080d18] text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-[1600px] flex-col lg:flex-row">
        <aside className="shrink-0 border-b border-white/10 bg-[#0d1423] p-5 lg:w-64 lg:border-b-0 lg:border-r lg:p-7 print:hidden">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-400 font-black text-slate-950">FX</span>
            <span className="font-bold tracking-wide">FRICTION <span className="text-cyan-300">X-RAY</span></span>
          </Link>
          <nav className="mt-8 flex flex-wrap gap-1 text-sm lg:mt-12 lg:flex-col" aria-label="Навигация по проекту">
            {nav.map(([href, text, id]) => (
              <Link key={href} href={href} aria-current={active === id ? "page" : undefined}
                className={`rounded-lg px-4 py-3 transition ${active === id ? "border border-cyan-400/25 bg-cyan-400/10 font-semibold text-cyan-200" : "text-slate-400 hover:bg-white/10 hover:text-white"}`}>{text}</Link>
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
