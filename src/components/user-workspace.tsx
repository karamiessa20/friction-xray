"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CloudShell } from "@/components/cloud-shell";
import { createClient } from "@/lib/supabase/client";
import { listCloudProcesses } from "@/lib/cloud-editor";
import type { BusinessProcess } from "@/types/process";

const toolLinks = [
  { href: "/cloud-processes", name: "Мои процессы", text: "Создать процесс, изменить этапы и плановые времена.", step: "01" },
  { href: "/plan-vs-actual", name: "План vs CSV", text: "Сопоставить оценки со средними значениями журнала.", step: "02" },
  { href: "/bottleneck-lab", name: "Диагностика задержек", text: "Определить этапы с наибольшим временем ожидания.", step: "03" },
  { href: "/scenario-lab", name: "Лаборатория сценариев", text: "Проверить гипотезу и сравнить расчётные варианты.", step: "04" },
  { href: "/economic-intelligence", name: "Экономический эффект", text: "Оценить реализуемую выгоду, издержки и окупаемость.", step: "05" },
  { href: "/decision-brief", name: "Единый отчёт", text: "Подготовить аналитическую записку для решения.", step: "06" },
];

const ru = (value: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(value);

export default function UserWorkspace() {
  const supabase = useMemo(() => createClient(), []);
  const [rows, setRows] = useState<BusinessProcess[]>([]);
  const [status, setStatus] = useState("Проверяем доступ и загружаем процессы...");
  const [busy, setBusy] = useState(true);
  const [signedOut, setSignedOut] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (error) throw error;
      if (!user) {
        setSignedOut(true);
        setRows([]);
        setStatus("Для доступа к рабочим данным войдите в аккаунт.");
        return;
      }
      setSignedOut(false);
      const accessible = await listCloudProcesses(supabase);
      setRows(accessible);
      setStatus(`Доступные процессы: ${accessible.length}. Данные загружены с учётом разрешений вашей учётной записи.`);
    } catch (err) {
      setRows([]);
      setStatus(err instanceof Error ? err.message : "Не удалось загрузить процессы.");
    } finally {
      setBusy(false);
    }
  }, [supabase]);
  useEffect(() => { void load(); }, [load]);

  const totalSteps = rows.reduce((sum, row) => sum + (row.steps?.length ?? 0), 0);
  return <CloudShell
    active="workspace"
    eyebrow="FRICTION X-RAY · ПОЛЬЗОВАТЕЛЬ"
    title="Моя рабочая область"
    description="Персональная точка входа для анализа доступных вам процессов. Данные доступны только в пределах действующих разрешений."
    actions={<button type="button" disabled={busy} onClick={() => void load()} className="rounded-xl border border-white/20 px-4 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/10 disabled:opacity-50">{busy ? "Загрузка..." : "↻ Обновить"}</button>}
  >
    <div className="mt-6 rounded-2xl border border-cyan-400/20 bg-gradient-to-r from-cyan-400/10 to-transparent p-6 sm:p-8">
      <span className="text-xs font-semibold tracking-[.15em] text-cyan-300">ВАШ РАБОЧИЙ МАРШРУТ</span>
      <h2 className="mt-3 text-2xl font-bold">От данных процесса до обоснованного решения.</h2>
      <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-300">Выберите существующий процесс или создайте новый. Затем оцените задержки, проверьте гипотезу и подготовьте отчёт. Управление сотрудниками и разрешениями выполняется отдельно.</p>
      <div className="mt-5 flex flex-wrap gap-3"><Link href="/cloud-processes" className="rounded-lg bg-cyan-400 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-cyan-300">Открыть мои процессы ↗</Link><Link href="/decision-brief" className="rounded-lg border border-white/20 px-5 py-3 text-sm font-bold text-white hover:bg-white/10">Сформировать аналитическую записку</Link></div>
    </div>
    <p className="mt-5 text-sm text-slate-300" role="status">{status}</p>
    {signedOut ? <Link href="/login" className="mt-4 inline-block rounded-xl bg-cyan-400 px-5 py-3 text-sm font-bold text-slate-950">Войти в систему</Link> : <>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-[#111b2d] p-5"><p className="text-xs text-slate-400">Доступные процессы</p><p className="mt-3 text-3xl font-extrabold">{busy ? "…" : rows.length}</p><p className="mt-1 text-xs text-slate-500">По данным PostgreSQL</p></div>
        <div className="rounded-2xl border border-white/10 bg-[#111b2d] p-5"><p className="text-xs text-slate-400">Этапов в доступных процессах</p><p className="mt-3 text-3xl font-extrabold">{busy ? "…" : totalSteps}</p><p className="mt-1 text-xs text-slate-500">По оценкам этапов</p></div>
        <div className="rounded-2xl border border-white/10 bg-[#111b2d] p-5"><p className="text-xs text-slate-400">Источник</p><p className="mt-3 text-xl font-extrabold text-cyan-300">PostgreSQL</p><p className="mt-1 text-xs text-slate-500">Существующие разрешения RLS</p></div>
      </div>
      <section className="mt-8"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">Мои доступные процессы</h2><Link href="/cloud-processes" className="text-sm font-semibold text-cyan-300 hover:underline">Открыть конструктор ↗</Link></div>
        {!busy && rows.length === 0 && <div className="mt-4 rounded-xl border border-dashed border-white/20 p-6 text-sm text-slate-400">Пока нет доступных процессов. Создайте первый процесс в конструкторе или запросите доступ у владельца.</div>}
        {rows.length > 0 && <div className="mt-4 grid gap-3 lg:grid-cols-2">{rows.slice(0, 6).map(row => {
          const cycle = (row.steps ?? []).reduce((sum, s) => sum + s.workMinutes + s.waitMinutes, 0);
          return <article key={row.id} className="rounded-2xl border border-white/10 bg-[#111b2d] p-5"><p className="text-xs font-semibold text-cyan-300">ОБЛАЧНЫЙ ПРОЦЕСС</p><h3 className="mt-2 break-words text-lg font-bold">{row.name}</h3><p className="mt-2 text-xs text-slate-400">Этапов: {row.steps?.length ?? 0} · Плановый цикл: {ru(cycle)} мин</p><div className="mt-5 flex flex-wrap gap-4"><Link href="/cloud-processes" className="text-sm font-semibold text-cyan-300 hover:underline">Конструктор ↗</Link><Link href="/decision-brief" className="text-sm font-semibold text-slate-200 hover:underline">Анализ ↗</Link></div></article>;
        })}</div>}
        {rows.length > 6 && <p className="mt-3 text-xs text-slate-400">Показаны первые 6 процессов. Все процессы доступны через конструктор.</p>}
      </section>
    </>}
    {/* FX_WORKSPACE_V24 — separate team/ownership access from the analyst route. */}
    <section className="mt-8 rounded-2xl border border-white/10 bg-[#111b2d] p-5 sm:p-6">
      <p className="text-xs font-bold uppercase tracking-[.12em] text-cyan-300">КОМАНДА И ПРАВА</p>
      <h2 className="mt-3 text-xl font-bold">Мои роли и доступы</h2>
      <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-400">Проверьте, какими процессами вы владеете, какие доступны вам как редактору или наблюдателю, и переходите к управлению доступом только для собственных процессов.</p>
      <Link href="/management" className="mt-4 inline-block rounded-xl border border-cyan-400/30 px-5 py-3 text-sm font-bold text-cyan-200 hover:bg-cyan-400/10">Открыть центр доступа ↗</Link>
    </section>
    <section className="mb-8 mt-10"><h2 className="text-xl font-bold">Инструменты аналитика</h2><p className="mt-2 text-sm text-slate-400">Доступность действий и чужих данных дополнительно контролируется существующими правами доступа.</p><div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{toolLinks.map(item => <Link key={item.href} href={item.href} className="rounded-2xl border border-white/10 bg-[#111b2d] p-5 transition hover:border-cyan-400/40 hover:bg-[#14233a]"><span className="font-mono text-xs text-cyan-300">{item.step}</span><h3 className="mt-5 font-bold">{item.name} ↗</h3><p className="mt-2 text-sm leading-6 text-slate-400">{item.text}</p></Link>)}</div></section>
  </CloudShell>;
}
