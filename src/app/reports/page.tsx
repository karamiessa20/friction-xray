"use client";

import Link from "next/link";
import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from "react";
import { calculateEconomicScenario, type EconomicInputs } from "@/lib/economic-analysis";
import { stepSignature, summarizeEvents, type EventDataset } from "@/lib/event-analysis";
import { EVENT_STORAGE_KEY, readEventDatasets } from "@/lib/event-storage";
import { PROCESS_STORAGE_KEY, readProcessStorage, saveSelectedProcessId, type StoredProcessState } from "@/lib/process-storage";
import { defaultReportSettings, readReportSettings, REPORT_STORAGE_KEY, saveReportSettings, type ReportSettings } from "@/lib/report-storage";
import type { ProcessStep } from "@/types/process";

const num = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(n);
const money = (n: number) => `${num(n)} ₽`;
const inputCls = "mt-2 w-full rounded-xl border border-white/15 bg-[#090f1c] px-3 py-3 text-sm text-white outline-none focus:border-cyan-400";

function sanitizeCsvCell(value: string): string {
  // Prevent a spreadsheet interpreting exported process names as formulas.
  const safe = /^[\s]*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function Stat({ label, value, note, accent = false }: { label: string; value: string; note?: string; accent?: boolean }) {
  return <div className="rounded-2xl border border-white/10 bg-[#111b2d] p-5">
    <p className="text-xs text-slate-400">{label}</p>
    <p className={`mt-3 text-2xl font-bold ${accent ? "text-emerald-300" : "text-white"}`}>{value}</p>
    {note && <p className="mt-2 text-xs text-slate-500">{note}</p>}
  </div>;
}

export default function ReportsPage() {
  const [processState, setProcessState] = useState<StoredProcessState | null>(null);
  const [processStatus, setProcessStatus] = useState("loading");
  const [datasets, setDatasets] = useState<Record<string, EventDataset>>({});
  const [saved, setSaved] = useState<ReportSettings>({});
  const [storeStatus, setStoreStatus] = useState("loading");
  const [saveFeedback, setSaveFeedback] = useState("");

  const reload = useCallback(() => {
    const p = readProcessStorage();
    setProcessStatus(p.status);
    setProcessState(p.status === "ok" ? p.data : null);
    const d = readEventDatasets();
    setDatasets(d.status === "ok" ? d.datasets : {});
    const r = readReportSettings();
    setStoreStatus(r.status);
    setSaved(r.status === "ok" ? r.values : {});
  }, []);

  useEffect(() => {
    reload();
    const onStorage = (ev: StorageEvent) => {
      if ([PROCESS_STORAGE_KEY, EVENT_STORAGE_KEY, REPORT_STORAGE_KEY, null].includes(ev.key)) reload();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", reload);
    return () => { window.removeEventListener("storage", onStorage); window.removeEventListener("focus", reload); };
  }, [reload]);

  const process = processState?.processes.find(p => p.id === processState.selectedId)
    ?? processState?.processes[0] ?? null;
  const eventData = process ? datasets[process.id] : undefined;
  const stale = Boolean(process && eventData && eventData.stepSignature !== stepSignature(process.steps));
  const datasetMetrics = useMemo(() => process && eventData && !stale
    ? summarizeEvents(process.steps, eventData.entries) : null, [process, eventData, stale]);
  const activeSteps: ProcessStep[] = useMemo(() => datasetMetrics?.stageAverages ?? process?.steps ?? [], [datasetMetrics, process]);
  const longestWait = activeSteps.reduce<ProcessStep | null>(
    (prev, step) => !prev || step.waitMinutes > prev.waitMinutes ? step : prev, null);
  const configured = process ? saved[process.id] : undefined;
  const selectedStage = activeSteps.find(s => s.id === configured?.stageId) ?? longestWait;
  const settings: EconomicInputs | null = selectedStage
    ? { ...(configured ?? defaultReportSettings(selectedStage.id)), stageId: selectedStage.id } : null;
  const result = useMemo(() => settings ? calculateEconomicScenario(activeSteps, settings) : null, [activeSteps, settings]);
  const dataSource = datasetMetrics ? `Журнал CSV (${datasetMetrics.caseCount} заявок)` : "Ручные оценки конструктора";

  function selectProcess(id: string) {
    if (saveSelectedProcessId(id)) { setSaveFeedback(""); reload(); }
    else setSaveFeedback("Не удалось сохранить выбор процесса.");
  }

  function update(field: keyof EconomicInputs, value: string) {
    if (!process || !settings) return;
    let next: EconomicInputs;
    if (field === "stageId") {
      next = { ...settings, stageId: value };
    } else {
      const maxima: Partial<Record<keyof EconomicInputs, number>> = {
        monthlyCases: 1_000_000, hourlyRateRub: 100_000_000,
        waitReductionPercent: 100, workReductionPercent: 100, realizablePercent: 100,
        monthlyOperatingCostRub: 1_000_000_000, oneTimeCostRub: 1_000_000_000,
      };
      const parsed = Number(value);
      const safe = Number.isFinite(parsed) ? Math.min(maxima[field] ?? 100, Math.max(0, parsed)) : 0;
      next = { ...settings, [field]: field === "monthlyCases" ? Math.floor(safe) : safe };
    }
    const written = saveReportSettings(process.id, next);
    if (written === "ok") { setSaved(old => ({ ...old, [process.id]: next })); setStoreStatus("ok"); setSaveFeedback("Параметры сценария сохранены в этом браузере."); }
    else setSaveFeedback(written === "invalid" ? "Сохранённые настройки повреждены. Они не перезаписаны." : "Не удалось сохранить: возможно, заполнено хранилище браузера.");
  }

  function downloadCsv() {
    if (!process || !settings || !result) return;
    const rows: Array<[string, string]> = [
      ["Процесс", process.name], ["Источник данных", dataSource],
      ["Время создания отчёта", new Date().toLocaleString("ru-RU")],
      ["Природа чисел", "Сценарный расчёт, не подтверждённая экономия"],
      ["Количество заявок в месяц (прогноз)", String(settings.monthlyCases)],
      ["Стоимость часа работы, руб", String(settings.hourlyRateRub)],
      ["Модифицируемый этап", selectedStage?.name ?? ""],
      ["Сокращение ожидания, %", String(settings.waitReductionPercent)],
      ["Сокращение работы, %", String(settings.workReductionPercent)],
      ["Доля реализуемой денежной экономии, %", String(settings.realizablePercent)],
      ["Дополнительные затраты в месяц, руб", String(settings.monthlyOperatingCostRub)],
      ["Разовые затраты, руб", String(settings.oneTimeCostRub)],
      ["Цикл до, мин", String(result.baselineCycleMinutes)],
      ["Цикл после, мин", String(result.optimizedCycleMinutes)],
      ["Сокращение цикла на заявку, мин", String(result.savedCycleMinutesPerCase)],
      ["Экономия ожидания, часов/мес", String(result.monthlyWaitingHoursAvoided)],
      ["Высвобождение рабочего времени, часов/мес", String(result.monthlyWorkingHoursFreed)],
      ["Денежный эквивалент высвобождённого времени, руб/мес", String(result.monthlyFreedCapacityValueRub)],
      ["Условная реализуемая экономия, руб/мес", String(result.estimatedMonthlyCashSavingRub)],
      ["Расчётный чистый эффект, руб/мес", String(result.estimatedNetMonthlyBenefitRub)],
    ];
    const csv = "\uFEFF" + rows.map(([a, b]) => `${sanitizeCsvCell(a)};${sanitizeCsvCell(b)}`).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = "friction-xray-economic-report.csv";
    document.body.appendChild(link); link.click(); link.remove();
    URL.revokeObjectURL(url);
  }

  const barMax = Math.max(1, result?.baselineCycleMinutes ?? 1);
  const printLine = "text-xs leading-6 text-slate-400 print:text-black";

  return <main className="min-h-screen bg-[#080d18] px-4 py-8 text-white print:bg-white print:p-0 print:text-black md:px-8">
    <div className="mx-auto max-w-6xl">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-6 print:border-black/20">
        <div><p className="text-xs font-bold uppercase tracking-[0.25em] text-cyan-400 print:text-black">Friction X-Ray / Reports</p>
          <h1 className="mt-2 text-3xl font-bold">Экономика и отчёты</h1>
          <p className="mt-2 text-sm text-slate-400 print:text-black">Сценарная оценка времени, ресурсов и возможного экономического эффекта</p>
        </div>
        <nav className="flex flex-wrap gap-2 print:hidden" aria-label="Навигация">
          <Link href="/" className="rounded-xl border border-white/20 px-4 py-2 text-sm hover:bg-white/10">Аналитика</Link>
          <Link href="/processes" className="rounded-xl border border-white/20 px-4 py-2 text-sm hover:bg-white/10">Конструктор</Link>
          <Link href="/data" className="rounded-xl border border-white/20 px-4 py-2 text-sm hover:bg-white/10">Центр данных</Link>
        </nav>
      </header>

      {processStatus === "loading" && <p className="mt-10">Загрузка сохранённых процессов...</p>}
      {processStatus !== "loading" && (!process || processStatus !== "ok") && <section className="mt-8 rounded-2xl border border-white/15 p-8">
        <h2 className="text-xl font-bold">Пока нечего анализировать</h2>
        <p className="mt-2 text-sm text-slate-400">Создайте процесс с этапами в конструкторе. Существующие данные не изменены.</p>
        <Link href="/processes" className="mt-4 inline-block text-cyan-300">Открыть конструктор →</Link>
      </section>}

      {process && processStatus === "ok" && <>
        <section className="mt-6 rounded-2xl border border-white/10 bg-[#111b2d] p-5 print:border-black/20 print:bg-white">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="min-w-0 flex-1 text-xs text-slate-400 print:text-black">Выберите процесс
              <select className={`${inputCls} print:border-black/20 print:bg-white print:text-black`} value={process.id} onChange={(e: ChangeEvent<HTMLSelectElement>) => selectProcess(e.target.value)}>
                {processState?.processes.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <span className={`rounded-full border px-3 py-2 text-xs ${datasetMetrics ? "border-emerald-500/40 text-emerald-300" : "border-amber-500/40 text-amber-300"} print:text-black`}>{dataSource}</span>
          </div>
          {stale && <p role="status" className="mt-4 rounded-lg border border-amber-500/30 p-3 text-sm text-amber-200 print:text-black">Структура этапов изменилась после импорта CSV. Используются ручные значения; повторно импортируйте журнал в Центре данных.</p>}
          <p className="mt-3 text-xs text-slate-400 print:text-black">{datasetMetrics ? `Средние по ${datasetMetrics.caseCount} завершённым заявкам. Источник: ${eventData?.fileName}.` : "Время этапов задано вручную; это оценки, а не замеры фактических заявок."}</p>
        </section>

        {!result || !settings ? <div className="mt-6 rounded-xl border border-dashed border-white/20 p-8 text-slate-400">Добавьте хотя бы один этап процесса.</div> : <>
          <section className="mt-6 grid gap-3 md:grid-cols-3">
            <Stat label="Цикл до улучшения" value={`${num(result.baselineCycleMinutes)} мин`} note="Работа + ожидание"/>
            <Stat label="Цикл после улучшения" value={`${num(result.optimizedCycleMinutes)} мин`} note="Моделируемый сценарий"/>
            <Stat label="Сокращение цикла" value={`${num(result.reductionPercent)}%`} note={`${num(result.savedCycleMinutesPerCase)} мин на заявку`} accent/>
          </section>

          <div className="mt-6 grid items-start gap-6 lg:grid-cols-[0.95fr_1.05fr]">
            <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6 print:border-black/20 print:bg-white">
              <h2 className="text-xl font-bold">Параметры сценария</h2>
              <p className={printLine}>Задайте гипотезы: они не изменяют исторические записи или этапы в конструкторе.</p>
              <div className="mt-5 space-y-4">
                <label className="block text-xs text-slate-400 print:text-black">Этап, который улучшаем
                  <select className={inputCls} value={settings.stageId} onChange={(e: ChangeEvent<HTMLSelectElement>) => update("stageId", e.target.value)}>
                    {activeSteps.map(s => <option key={s.id} value={s.id}>{s.name || "Без названия"}</option>)}
                  </select>
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  {([
                    ["monthlyCases", "Заявок в месяц (прогноз)", 1],
                    ["hourlyRateRub", "Стоимость рабочего часа, ₽", 1],
                    ["waitReductionPercent", "Сокращение ожидания, %", 1],
                    ["workReductionPercent", "Сокращение работы, %", 1],
                    ["realizablePercent", "Реализуемая денежная доля, %", 1],
                    ["monthlyOperatingCostRub", "Расходы в месяц, ₽", 1],
                    ["oneTimeCostRub", "Разовые расходы, ₽", 1],
                  ] as const).map(([field, label, step]) =>
                    <label key={field} className="block text-xs text-slate-400 print:text-black">{label}
                      <input className={inputCls} type="number" min={0} step={step} inputMode="decimal" value={settings[field]} onChange={(e: ChangeEvent<HTMLInputElement>) => update(field, e.target.value)}/>
                    </label>)}
                </div>
              </div>
              <p aria-live="polite" className="mt-4 text-xs text-cyan-300 print:hidden">{saveFeedback || (storeStatus === "invalid" ? "Ошибка сохранённых настроек. Они не перезаписаны." : "Параметры сохраняются только в текущем браузере.")}</p>
              {storeStatus === "invalid" && <p className="mt-2 text-xs text-rose-300">Некорректный формат сохранённых настроек. Данные не удалены.</p>}
            </section>

            <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6 print:border-black/20 print:bg-white">
              <h2 className="text-xl font-bold">Эффект на процесс</h2>
              <p className={printLine}>Модель последовательного процесса без параллельных этапов.</p>
              <div className="mt-6 space-y-5">
                {([
                  ["До", result.baselineCycleMinutes, "bg-orange-400"],
                  ["После", result.optimizedCycleMinutes, "bg-cyan-400"],
                ] as const).map(([label, duration, color]) =>
                  <div key={label}>
                    <div className="flex justify-between text-sm"><span>{label}</span><span>{num(duration)} мин</span></div>
                    <div className="mt-2 h-4 overflow-hidden rounded bg-white/10 print:bg-gray-200"><div className={`h-full ${color}`} style={{ width: `${duration / barMax * 100}%` }} /></div>
                  </div>)}
              </div>
              <div className="mt-7 grid gap-3 sm:grid-cols-2">
                <Stat label="Сэкономлено ожидания" value={`${num(result.savedWaitMinutesPerCase)} мин`} note="На одну заявку"/>
                <Stat label="Высвобождено работы" value={`${num(result.savedWorkMinutesPerCase)} мин`} note="На одну заявку"/>
                <Stat label="Ожидание за месяц" value={`${num(result.monthlyWaitingHoursAvoided)} ч`} note="Сэкономленные часы ожидания"/>
                <Stat label="Работа за месяц" value={`${num(result.monthlyWorkingHoursFreed)} ч`} note="Высвобожденные человеко-часы"/>
              </div>
              <p className="mt-4 text-xs leading-6 text-amber-200 print:text-black">Важно: сокращение ожидания само по себе не означает сокращение фонда оплаты труда. В денежный расчёт входит только условно реализуемая экономия рабочего времени.</p>
            </section>
          </div>

          <section className="mt-6 rounded-2xl border border-white/10 bg-[#111b2d] p-6 print:border-black/20 print:bg-white">
            <h2 className="text-xl font-bold">Экономический расчёт</h2>
            <p className={printLine}>Все суммы — расчётная модель, не подтверждённая фактическая экономия предприятия.</p>
            <div className="mt-5 grid gap-3 md:grid-cols-3">
              <Stat label="Трудозатраты до, денежный эквивалент / мес" value={money(result.baselineLaborCostEquivalentRub)}/>
              <Stat label="Высвобождённая мощность, денежный эквивалент / мес" value={money(result.monthlyFreedCapacityValueRub)}/>
              <Stat label="Условная экономия расходов / мес" value={money(result.estimatedMonthlyCashSavingRub)} note={`С учётом реализуемой доли ${num(settings.realizablePercent)}%`}/>
              <Stat label="Чистый эффект / мес (модель)" value={money(result.estimatedNetMonthlyBenefitRub)} accent={result.estimatedNetMonthlyBenefitRub > 0}/>
              <Stat label="Баланс за первый месяц (модель)" value={money(result.estimatedFirstMonthBalanceRub)}/>
              <Stat label="Окупаемость разовых затрат" value={result.paybackMonths === null ? "Не рассчитана" : `${num(result.paybackMonths)} мес`} note="Только при положительном ежемесячном эффекте"/>
            </div>
            <p className="mt-4 text-xs text-slate-400 print:text-black">Баланс за 12 месяцев с учётом разовых затрат: <strong>{money(result.estimatedAnnualBalanceRub)}</strong>. Если высвобожденные часы используются для других задач, эффект может выражаться в производительности, а не в снижении выплат.</p>
          </section>

          <section className="mt-6 rounded-2xl border border-white/10 bg-[#111b2d] p-6 print:border-black/20 print:bg-white">
            <h2 className="text-xl font-bold">Ограничения и происхождение данных</h2>
            <p className="mt-2 text-sm leading-7 text-slate-400 print:text-black">Источник: {dataSource}. Месячный объём, стоимость труда, проценты сокращения и реализации экономии задаются пользователем и не подтверждаются CSV. Результаты рассчитаны при неизменной последовательности этапов и количестве заявок. Реальные расходы зависят от договоров, ставок, загрузки персонала и внедрения изменений.</p>
            <div className="mt-5 flex flex-wrap gap-3 print:hidden">
              <button type="button" onClick={downloadCsv} className="rounded-xl bg-cyan-400 px-5 py-3 text-sm font-bold text-[#07101b] hover:bg-cyan-300">Скачать отчёт CSV</button>
              <button type="button" onClick={() => window.print()} className="rounded-xl border border-white/20 px-5 py-3 text-sm font-semibold hover:bg-white/10">Печать / сохранить PDF</button>
            </div>
          </section>
        </>}
      </>}
      <footer className="mt-8 text-center text-xs text-slate-500 print:text-black">Friction X-Ray · Учебный прототип v0.5 · Расчётные сценарии; не финансовый аудит</footer>
    </div>
  </main>;
}
