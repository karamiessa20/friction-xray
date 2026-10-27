"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { listCloudProcesses } from "@/lib/cloud-editor";
import { calculateProcessMetrics } from "@/lib/process-metrics";
import {
  calculateEconomicScenario,
  DEFAULT_ECONOMICS,
  type EconomicInputs,
} from "@/lib/economic-analysis";
import type { BusinessProcess, ProcessStep } from "@/types/process";

type LoadState = "loading" | "ready" | "signed-out" | "error";
const fmt = (n: number) =>
  new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);
const rub = (n: number) => `${fmt(n)} ₽`;
const formInput = "mt-2 w-full rounded-xl border border-white/15 bg-[#080d18] px-3 py-3 text-sm text-white outline-none focus:border-cyan-400";
const btn = "inline-flex items-center justify-center rounded-xl border border-white/20 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50";

/** Prefix dangerous CSV values to avoid spreadsheet formula injection. */
function csvCell(value: string | number): string {
  const text = String(value);
  const safe = /^[\s]*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadReport(process: BusinessProcess, input: EconomicInputs) {
  const result = calculateEconomicScenario(process.steps, input);
  if (!result) return;
  const rows: (string | number)[][] = [
    ["Friction X-Ray", "Облачная аналитика v0.9"],
    ["Источник", "PostgreSQL / оценки этапов (не CSV-журнал)"],
    ["Процесс", process.name],
    ["Количество этапов", process.steps.length],
    ["Работа до, мин", result.baselineWorkMinutes],
    ["Ожидание до, мин", result.baselineWaitMinutes],
    ["Цикл до, мин", result.baselineCycleMinutes],
    ["Цикл после (сценарий), мин", result.optimizedCycleMinutes],
    ["Снижение цикла, %", result.reductionPercent],
    ["Заявок в месяц (прогноз)", input.monthlyCases],
    ["Стоимость часа работы, руб", input.hourlyRateRub],
    ["Высвобождённые часы работы в месяц", result.monthlyWorkingHoursFreed],
    ["Сокращённое ожидание в месяц, ч", result.monthlyWaitingHoursAvoided],
    ["Условная денежная экономия в месяц, руб", result.estimatedMonthlyCashSavingRub],
    ["Расходы в месяц, руб", input.monthlyOperatingCostRub],
    ["Оценка чистого эффекта в месяц, руб", result.estimatedNetMonthlyBenefitRub],
    ["Примечание", "Сценарный расчёт, не подтверждённая фактическая экономия"],
    [],
    ["Этап", "Работа (мин)", "Ожидание (мин)"],
    ...process.steps.map((step) => [step.name, step.workMinutes, step.waitMinutes]),
  ];
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(";")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "friction-xray-cloud-report.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function MetricCard({ title, value, detail, highlight = false }: {
  title: string; value: string; detail: string; highlight?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#111b2d] p-5">
      <p className="text-sm text-slate-400">{title}</p>
      <p className={`mt-4 text-3xl font-bold tracking-tight ${highlight ? "text-emerald-300" : "text-white"}`}>{value}</p>
      <p className="mt-2 text-xs text-slate-500">{detail}</p>
    </div>
  );
}

export default function CloudAnalyticsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [status, setStatus] = useState<LoadState>("loading");
  const [message, setMessage] = useState("");
  const [processes, setProcesses] = useState<BusinessProcess[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [stageId, setStageId] = useState("");
  const [settings, setSettings] = useState(DEFAULT_ECONOMICS);
  const [refreshing, setRefreshing] = useState(false);

  const reload = useCallback(async () => {
    setRefreshing(true);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) {
        setProcesses([]);
        setSelectedId("");
        setStatus("signed-out");
        setMessage("Для просмотра облачных процессов войдите в систему.");
        return;
      }
      const rows = await listCloudProcesses(supabase);
      setProcesses(rows);
      setSelectedId((previous) => rows.some((p) => p.id === previous) ? previous : (rows[0]?.id ?? ""));
      setStatus("ready");
      setMessage(`Данные загружены из PostgreSQL: ${rows.length} процессов.`);
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "Не удалось получить данные из Supabase.");
    } finally {
      setRefreshing(false);
    }
  }, [supabase]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const selected = processes.find((p) => p.id === selectedId) ?? null;
  const metrics = useMemo(() => calculateProcessMetrics(selected?.steps ?? []), [selected]);
  const target = selected?.steps.find((s) => s.id === stageId) ??
    metrics.slowestWaitingStep ?? selected?.steps[0] ?? null;
  const scenario: EconomicInputs | null = target ? { stageId: target.id, ...settings } : null;
  const result = selected && scenario ? calculateEconomicScenario(selected.steps, scenario) : null;
  const maxStep = Math.max(1, ...(selected?.steps.map((s) => s.workMinutes + s.waitMinutes) ?? []));

  const changeNumber = (field: keyof typeof DEFAULT_ECONOMICS, event: ChangeEvent<HTMLInputElement>) => {
    const number = Number(event.target.value);
    setSettings((old) => ({ ...old, [field]: Number.isFinite(number) ? number : 0 }));
  };

  return (
    <main className="min-h-screen bg-[#080d18] text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-[1540px] flex-col lg:flex-row">
        <aside className="shrink-0 border-b border-white/10 bg-[#0d1423] px-5 py-5 lg:w-64 lg:border-b-0 lg:border-r lg:p-7 print:hidden">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-400 font-black text-slate-950">FX</span>
            <span className="font-semibold">FRICTION <span className="text-cyan-300">X-RAY</span></span>
          </Link>
          <nav className="mt-7 flex flex-wrap gap-2 text-sm lg:mt-12 lg:flex-col" aria-label="Навигация">
            <Link href="/cloud-analytics" aria-current="page" className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-4 py-3 font-semibold text-cyan-200">Облачная аналитика</Link>
            <Link href="/cloud-processes" className="rounded-lg px-4 py-3 text-slate-300 hover:bg-white/10">Облачный конструктор</Link>
            <Link href="/cloud-sync" className="rounded-lg px-4 py-3 text-slate-300 hover:bg-white/10">Перенос из браузера</Link>
            <Link href="/data" className="rounded-lg px-4 py-3 text-slate-300 hover:bg-white/10">Локальный CSV-центр</Link>
            <Link href="/reports" className="rounded-lg px-4 py-3 text-slate-300 hover:bg-white/10">Локальные отчёты</Link>
            <Link href="/login" className="rounded-lg px-4 py-3 text-slate-300 hover:bg-white/10">Аккаунт / выход</Link>
          </nav>
          <p className="mt-10 text-xs leading-5 text-slate-500">v0.9 · чтение PostgreSQL · RLS · без изменения исходных записей</p>
        </aside>

        <div className="min-w-0 flex-1 p-5 md:p-10">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-7">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.22em] text-cyan-400">Cloud Process Intelligence</p>
              <h1 className="mt-2 text-3xl font-bold md:text-4xl">Облачная аналитика</h1>
              <p className="mt-2 text-sm text-slate-400">Сценарная оценка времени и экономики по данным этапов из PostgreSQL</p>
            </div>
            <button type="button" onClick={() => void reload()} disabled={refreshing} className={btn}>
              {refreshing ? "Обновление..." : "↻ Обновить из базы"}
            </button>
          </header>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs font-semibold text-emerald-300">Источник: PostgreSQL</span>
            <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold text-amber-200">ОЦЕНКИ ЭТАПОВ · НЕ ЖУРНАЛ CSV</span>
          </div>
          <p role="status" className={`mt-4 text-sm ${status === "error" ? "text-rose-300" : "text-slate-400"}`}>{status === "loading" ? "Соединение с Supabase..." : message}</p>

          {status === "signed-out" && (
            <section className="mt-6 rounded-2xl border border-white/10 bg-[#111b2d] p-8">
              <h2 className="text-xl font-bold">Сначала войдите в аккаунт</h2>
              <Link href="/login" className="mt-5 inline-block rounded-xl bg-cyan-400 px-5 py-3 font-bold text-slate-950">Перейти ко входу →</Link>
            </section>
          )}
          {status === "error" && (
            <div role="alert" className="mt-5 rounded-xl border border-rose-400/30 bg-rose-400/10 p-5 text-sm text-rose-100">
              Проверьте интернет, сессию и доступ к Supabase. Локальные данные не изменены.
            </div>
          )}
          {status === "ready" && processes.length === 0 && (
            <section className="mt-6 rounded-xl border border-white/10 bg-[#111b2d] p-7">
              <p className="text-lg font-semibold">Пока нет облачных процессов</p>
              <Link className="mt-4 inline-block text-cyan-300 underline" href="/cloud-processes">Создать процесс в облаке →</Link>
            </section>
          )}
          {status === "ready" && selected && (
            <>
              <section className="mt-6 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <label className="min-w-0 flex-1 text-xs font-semibold uppercase tracking-wider text-slate-400" htmlFor="process-select">
                    Выберите процесс
                    <select id="process-select" value={selected.id} onChange={(event) => { setSelectedId(event.target.value); setStageId(""); }} className={formInput}>
                      {processes.map((process) => <option value={process.id} key={process.id}>{process.name}</option>)}
                    </select>
                  </label>
                  <Link href="/cloud-processes" className={btn}>Изменить в конструкторе ↗</Link>
                </div>
                <p className="mt-3 text-xs text-slate-500">{selected.steps.length} этапов. Изменения в конструкторе видны после нажатия «Обновить из базы».</p>
              </section>

              <section aria-label="Показатели" className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <MetricCard title="Текущий цикл" value={`${fmt(metrics.cycleMinutes)} мин`} detail="Работа + ожидание" />
                <MetricCard title="После улучшения" value={`${fmt(result?.optimizedCycleMinutes ?? metrics.cycleMinutes)} мин`} detail="Модель, не фактический результат" />
                <MetricCard title="Сокращение цикла" value={`${fmt(result?.reductionPercent ?? 0)}%`} detail="На одну заявку" highlight />
                <MetricCard title="Доля ожидания" value={`${fmt(metrics.waitingPercentage)}%`} detail="Ожидание / весь цикл" />
              </section>

              <div className="mt-6 grid items-start gap-6 xl:grid-cols-[1.1fr_1fr]">
                <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
                  <h2 className="text-xl font-bold">Карта этапов</h2>
                  <p className="mt-2 text-sm text-slate-400">{selected.name} · расчёт для последовательного процесса</p>
                  <div className="mt-7 space-y-6">
                    {selected.steps.map((step: ProcessStep) => {
                      const total = step.workMinutes + step.waitMinutes;
                      const workRatio = total > 0 ? step.workMinutes / total * 100 : 0;
                      return (
                        <div key={step.id}>
                          <div className="mb-2 flex items-start justify-between gap-3 text-sm"><span className="font-semibold">{step.name}</span><span className="shrink-0 font-mono text-cyan-300">{fmt(total)} мин</span></div>
                          <div className="h-3 overflow-hidden rounded-full bg-white/10"><div className="flex h-full" style={{ width: `${total / maxStep * 100}%` }}><div className="bg-cyan-400" style={{ width: `${workRatio}%` }} /><div className="flex-1 bg-orange-400" /></div></div>
                          <p className="mt-2 text-xs text-slate-500">Работа: {fmt(step.workMinutes)} мин · Ожидание: {fmt(step.waitMinutes)} мин</p>
                        </div>
                      );
                    })}
                    {!selected.steps.length && <p className="text-sm text-slate-400">В процессе нет этапов. Добавьте их в облачном конструкторе.</p>}
                  </div>
                  <div className="mt-7 flex flex-wrap gap-5 border-t border-white/10 pt-5 text-sm">
                    <p className="text-cyan-300">Работа: {fmt(metrics.workMinutes)} мин</p>
                    <p className="text-orange-300">Ожидание: {fmt(metrics.waitMinutes)} мин</p>
                  </div>
                </section>

                <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
                  <h2 className="text-xl font-bold">Лаборатория сценариев</h2>
                  <p className="mt-2 text-sm text-slate-400">Выберите один этап и смоделируйте сокращение работы и ожидания.</p>
                  {target ? (
                    <>
                      <label className="mt-6 block text-xs text-slate-400">Этап улучшения
                        <select value={target.id} onChange={(event) => setStageId(event.target.value)} className={formInput}>
                          {selected.steps.map((step) => <option key={step.id} value={step.id}>{step.name}</option>)}
                        </select>
                      </label>
                      <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        {([
                          ["monthlyCases", "Заявок в месяц"],
                          ["hourlyRateRub", "Стоимость часа, ₽"],
                          ["waitReductionPercent", "Сокращение ожидания, %"],
                          ["workReductionPercent", "Сокращение работы, %"],
                          ["realizablePercent", "Реализуемая денежная доля, %"],
                          ["monthlyOperatingCostRub", "Расходы в месяц, ₽"],
                          ["oneTimeCostRub", "Разовые расходы, ₽"],
                        ] as const).map(([key, label]) => (
                          <label key={key} className="block text-xs text-slate-400">{label}
                            <input type="number" min="0" max={["waitReductionPercent", "workReductionPercent", "realizablePercent"].includes(key) ? "100" : undefined} step={key === "monthlyCases" ? 1 : "any"} value={settings[key]} onChange={(e) => changeNumber(key, e)} className={formInput} />
                          </label>
                        ))}
                      </div>
                      {!result && <p role="alert" className="mt-4 text-sm text-rose-300">Проверьте параметры: проценты 0–100, количество заявок — целое неотрицательное число, остальные значения неотрицательные.</p>}
                      {result && (
                        <>
                          <div className="mt-6 grid grid-cols-2 gap-3">
                            <MetricCard title="Экономия ожидания / месяц" value={`${fmt(result.monthlyWaitingHoursAvoided)} ч`} detail="Не денежная экономия" />
                            <MetricCard title="Освобождено работы / месяц" value={`${fmt(result.monthlyWorkingHoursFreed)} ч`} detail="Человеко-часы" />
                            <MetricCard title="Условная денежная экономия" value={rub(result.estimatedMonthlyCashSavingRub)} detail="Только реализуемая доля" highlight />
                            <MetricCard title="Чистый эффект / месяц" value={rub(result.estimatedNetMonthlyBenefitRub)} detail="За вычетом операционных затрат" />
                          </div>
                          <p className="mt-5 rounded-xl border border-amber-400/25 bg-amber-400/5 p-4 text-xs leading-6 text-amber-200">Сокращение ожидания не означает автоматическое сокращение затрат на персонал. Все финансовые значения — предположения модели, а не проверенная экономия.</p>
                          <div className="mt-5 flex flex-wrap gap-2 print:hidden">
                            <button className="rounded-xl bg-cyan-400 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-cyan-300" onClick={() => downloadReport(selected, scenario!)}>Экспорт CSV</button>
                            <button className={btn} onClick={() => window.print()}>Печать / PDF</button>
                          </div>
                        </>
                      )}
                    </>
                  ) : (
                    <p className="mt-6 text-sm text-slate-400">Добавьте этапы для моделирования.</p>
                  )}
                </section>
              </div>
              <p className="mt-7 text-center text-xs text-slate-500">Friction X-Ray v0.9 · Облачный процесс + сценарный расчёт · Не заменяет фактическую проверку</p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
