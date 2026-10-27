"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from "react";
import Link from "next/link";
import type { BusinessProcess, ProcessStep } from "@/types/process";
import { CloudShell } from "@/components/cloud-shell";
import { createClient } from "@/lib/supabase/client";
import { listCloudProcesses } from "@/lib/cloud-editor";
import { loadCloudDataset, datasetCompatible } from "@/lib/cloud-datasets";
import { getPreferredCloudProcessId, setPreferredCloudProcessId } from "@/lib/cloud-selection";
import { summarizeEvents, type EventDataset } from "@/lib/event-analysis";
import { calculateProcessMetrics } from "@/lib/process-metrics";
import { calculateEconomicScenario, DEFAULT_ECONOMICS } from "@/lib/economic-analysis";
import { compareSources, sourcesMatch, readCloudSourcePreference, writeCloudSourcePreference, resolveCloudSource, type CloudSource } from "@/lib/cloud-source";

const fmt = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);
const rub = (n: number) => `${fmt(n)} ₽`;
const control = "mt-2 w-full rounded-lg border border-white/15 bg-[#080d18] px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400";
const btn = "rounded-xl border border-white/20 px-4 py-3 text-sm font-medium hover:bg-white/10 disabled:opacity-50";

function csvCell(value: string | number): string {
  const s = String(value);
  const safe = /^[\s]*[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}
function downloadCsv(rows: (string | number)[][]) {
  const body = "\uFEFF" + rows.map(r => r.map(csvCell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([body], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = "friction-xray-cloud-report-v1.csv"; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Stat({ title, value, detail, accent }: { title: string; value: string; detail?: string; accent?: boolean }) {
  return <div className="rounded-2xl border border-white/10 bg-[#111b2d] p-5">
    <p className="text-xs text-slate-400">{title}</p>
    <p className={`mt-3 text-3xl font-bold ${accent ? "text-emerald-300" : "text-white"}`}>{value}</p>
    {detail && <p className="mt-2 text-xs text-slate-500">{detail}</p>}
  </div>;
}

export default function CloudWorkspace({ mode }: { mode: "dashboard" | "reports" }) {
  const supabase = useMemo(() => createClient(), []);
  const [processes, setProcesses] = useState<BusinessProcess[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [dataset, setDataset] = useState<EventDataset | null>(null);
  const [datasetError, setDatasetError] = useState("");
  const [source, setSource] = useState<CloudSource>("steps");
  const [userId, setUserId] = useState("");
  const [loadingDataset, setLoadingDataset] = useState(false);
  const [stageId, setStageId] = useState("");
  const [settings, setSettings] = useState(DEFAULT_ECONOMICS);
  const [status, setStatus] = useState("Загрузка данных из Supabase...");
  const [signedOut, setSignedOut] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    setBusy(true);
    try {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (error) throw error;
      if (!user) { setSignedOut(true); setUserId(""); setProcesses([]); setStatus("Войдите в аккаунт для работы с облаком."); return; }
      setSignedOut(false); setUserId(user.id);
      const rows = await listCloudProcesses(supabase);
      setProcesses(rows);
      setSelectedId(old => {
        const preferred = old || getPreferredCloudProcessId();
        return rows.some(p => p.id === preferred) ? preferred : (rows[0]?.id ?? "");
      });
      setStatus(`Из PostgreSQL загружено процессов: ${rows.length}.`);
    } catch (e) { setStatus(e instanceof Error ? e.message : "Ошибка соединения с PostgreSQL."); }
    finally { setBusy(false); }
  }, [supabase]);

  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    let active = true;
    setDataset(null); setDatasetError(""); setSource("steps");
    setLoadingDataset(Boolean(selectedId && userId && !signedOut));
    if (signedOut || !selectedId || !userId) return;
    void loadCloudDataset(supabase, selectedId).then(data => {
      if (!active) return;
      setDataset(data);
      const process = processes.find(p => p.id === selectedId);
      const validCsv = Boolean(process && data && datasetCompatible(process, data));
      setSource(resolveCloudSource(readCloudSourcePreference(userId, selectedId), validCsv));
      setLoadingDataset(false);
    }).catch(e => { if (active) { setDatasetError(e instanceof Error ? e.message : "Ошибка журнала."); setLoadingDataset(false); } });
    return () => { active = false; };
  }, [selectedId, supabase, processes, signedOut, userId]);

  const selected = processes.find(p => p.id === selectedId) ?? null;
  const compatible = Boolean(selected && dataset && datasetCompatible(selected, dataset));
  const summary = selected && compatible && dataset ? summarizeEvents(selected.steps, dataset.entries) : null;
  const comparison = selected && summary ? compareSources(selected.steps, summary.stageAverages) : [];
  const sameNumbers = Boolean(summary && sourcesMatch(comparison));
  const isCsv = source === "csv" && Boolean(summary);
  const steps: ProcessStep[] = (isCsv && summary ? summary.stageAverages : selected?.steps) ?? [];
  const metrics = useMemo(() => calculateProcessMetrics(steps), [steps]);
  const chosenStage = steps.find(s => s.id === stageId) ?? metrics.slowestWaitingStep ?? steps[0] ?? null;
  const scenario = chosenStage ? calculateEconomicScenario(steps, { ...settings, stageId: chosenStage.id }) : null;
  const maxStep = Math.max(1, ...steps.map(s => s.workMinutes + s.waitMinutes));

  function changeSource(next: CloudSource) {
    const safe = next === "csv" && !summary ? "steps" : next;
    setSource(safe);
    if (userId && selectedId) writeCloudSourcePreference(userId, selectedId, safe);
  }
  function changeNumber(key: keyof typeof DEFAULT_ECONOMICS, e: ChangeEvent<HTMLInputElement>) {
    const n = Number(e.target.value);
    setSettings(prev => ({ ...prev, [key]: Number.isFinite(n) ? n : 0 }));
  }
  function exportReport() {
    if (!selected || !scenario) return;
    const rows: (string | number)[][] = [
      ["Friction X-Ray", "Cloud Report v1.0"],
      ["Процесс", selected.name],
      ["Источник", isCsv ? `Проверенный CSV: ${dataset?.fileName ?? ""}` : "Оценки этапов PostgreSQL (не CSV)"],
      ["Важное", "Сценарные предположения; не фактическая денежная экономия"],
      ["Заявок в CSV", isCsv ? summary?.caseCount ?? 0 : "не применимо"],
      ["Статус CSV", summary ? (sameNumbers ? "Средние равны оценкам этапов (демо-возможность)" : "Средние отличаются от оценок") : "Проверенный журнал не выбран"],
      ["Сравнение с оценками, полный цикл, мин", calculateProcessMetrics(selected.steps).cycleMinutes],
      ["Работа до, мин", scenario.baselineWorkMinutes],
      ["Ожидание до, мин", scenario.baselineWaitMinutes],
      ["Полный цикл до, мин", scenario.baselineCycleMinutes],
      ["Цикл после, мин", scenario.optimizedCycleMinutes],
      ["Снижение цикла, %", scenario.reductionPercent],
      ["Заявок в месяц (прогноз)", settings.monthlyCases],
      ["Ставка, ₽/ч", settings.hourlyRateRub],
      ["Сокращение ожидания, %", settings.waitReductionPercent],
      ["Сокращение работы, %", settings.workReductionPercent],
      ["Реализуемая доля, %", settings.realizablePercent],
      ["Издержки в месяц, ₽", settings.monthlyOperatingCostRub],
      ["Разовые издержки, ₽", settings.oneTimeCostRub],
      ["Оценка денежной экономии/мес, ₽", scenario.estimatedMonthlyCashSavingRub],
      ["Чистый денежный эффект/мес, ₽", scenario.estimatedNetMonthlyBenefitRub],
      [],
      ["Этап", "Работа, мин", "Ожидание, мин"],
      ...steps.map(s => [s.name, s.workMinutes, s.waitMinutes]),
    ];
    downloadCsv(rows);
  }

  return <CloudShell active={mode === "dashboard" ? "dashboard" : "reports"}
    eyebrow="Friction X-Ray · Unified Cloud Platform v1.0"
    title={mode === "dashboard" ? "Панель управления" : "Экономика и отчёты"}
    description="Единый источник данных: PostgreSQL · показатели из оценок этапов или проверенных журналов CSV"
    actions={<button className={btn} disabled={busy} onClick={() => void reload()}>{busy ? "Загрузка..." : "↻ Обновить из базы"}</button>}>
    <p className="mt-5 text-sm text-slate-300" role="status">{status}</p>
    {signedOut ? <Link href="/login" className="mt-5 inline-block rounded-xl bg-cyan-400 px-5 py-3 text-sm font-bold text-slate-950">Войти в систему</Link> : <>
      {processes.length > 0 && <section className="mt-6 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <label className="block text-sm text-slate-300">Выберите процесс
          <select className={control} value={selectedId} onChange={e => { setSelectedId(e.target.value); setPreferredCloudProcessId(e.target.value); }}>
            {processes.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300">Источник: PostgreSQL</span>
          <label className="text-xs text-slate-400">Источник показателей
            <select aria-label="Источник показателей" value={isCsv ? "csv" : "steps"} onChange={e => changeSource(e.target.value as CloudSource)}
              disabled={loadingDataset} className="ml-3 rounded-lg border border-white/20 bg-[#080d18] p-2 text-sm text-white disabled:opacity-60">
              <option value="steps">Оценки этапов PostgreSQL</option>
              {summary && <option value="csv">Среднее по CSV ({summary.caseCount} заявок)</option>}
            </select>
          </label>
          <Link href="/cloud-processes" className="text-xs text-cyan-300 underline">Редактировать процесс</Link>
          <Link href="/cloud-data" className="text-xs text-cyan-300 underline">Загрузить CSV</Link>
        </div>
        <div className="mt-4 rounded-xl border border-white/10 bg-[#080d18] p-4" data-testid="source-status">
          <p className="text-sm font-semibold text-white">Сейчас в расчётах: {isCsv ? "CSV — среднее по завершённым заявкам" : "Оценки этапов PostgreSQL"}</p>
          {loadingDataset ? <p className="mt-2 text-sm text-slate-400">Проверяем CSV в PostgreSQL...</p> : summary ? <>
            <p className="mt-2 text-xs text-slate-300">CSV: {dataset?.fileName} · {summary.caseCount} заявок · импорт: {dataset?.importedAt}</p>
            <p className="mt-2 text-sm text-slate-300">{sameNumbers
              ? "Средние CSV равны оценкам этапов. Такое возможно для файла, сгенерированного из этих же значений. Это НЕ означает, что переключение источника не сработало."
              : "Средние CSV отличаются от оценок этапов. Сравните значения ниже."}</p>
            <div className="mt-3 flex flex-wrap gap-2 print:hidden">
              <button type="button" onClick={() => changeSource("csv")} className={btn} disabled={isCsv}>Использовать CSV</button>
              <button type="button" onClick={() => changeSource("steps")} className={btn} disabled={!isCsv}>Использовать оценки</button>
              <Link href="/quality" className={`${btn} inline-block`}>Проверить качество данных</Link>
            </div>
          </> : <p className="mt-2 text-sm text-slate-400">{dataset ? "CSV недействителен после изменения этапов." : "Проверенного CSV нет. Доступны только оценки этапов."} Для импорта откройте Центр данных.</p>}
        </div>
        {summary && <details className="mt-4 rounded-xl border border-cyan-400/20 bg-cyan-400/5 p-4" open>
          <summary className="cursor-pointer text-sm font-semibold text-cyan-200">Сравнение источников: оценки этапов ↔ CSV</summary>
          <p className="mt-2 text-xs text-slate-400">Разница = CSV минус оценки. Файл-пример по умолчанию повторяет оценки и даёт нулевые различия.</p>
          <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[530px] text-left text-xs">
            <thead className="border-b border-white/20 text-slate-400"><tr><th className="p-2">Этап</th><th className="p-2">Оценка</th><th className="p-2">CSV</th><th className="p-2">Разница</th></tr></thead>
            <tbody>{comparison.map(row => <tr className="border-b border-white/10" key={row.id}>
              <td className="p-2">{row.name}</td><td className="p-2">{fmt(row.plannedTotal)} мин</td><td className="p-2">{fmt(row.csvTotal)} мин</td>
              <td className={`p-2 font-semibold ${Math.abs(row.deltaMinutes) < 0.001 ? "text-slate-400" : "text-amber-300"}`}>{row.deltaMinutes > 0 ? "+" : ""}{fmt(row.deltaMinutes)} мин</td>
            </tr>)}</tbody>
          </table></div>
        </details>}
        {dataset && !compatible && <p className="mt-3 text-xs text-amber-300">CSV-журнал устарел после изменения этапов. Используются оценки этапов.</p>}
        {datasetError && <p role="alert" className="mt-3 text-xs text-amber-300">Облачный CSV недоступен: {datasetError}. Оценки этапов доступны.</p>}
      </section>}
      {!selected && !busy && <p className="mt-7 text-sm text-slate-400">Нет процессов. <Link className="text-cyan-300 underline" href="/cloud-processes">Создайте первый облачный процесс.</Link></p>}
      {selected && <>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat title="Текущий цикл" value={`${fmt(metrics.cycleMinutes)} мин`} detail={isCsv ? "Среднее CSV · работа + ожидание" : "Оценка этапов · работа + ожидание"}/>
          <Stat title="После улучшения" value={`${fmt(scenario?.optimizedCycleMinutes ?? metrics.cycleMinutes)} мин`} detail="Сценарий, не факт"/>
          <Stat title="Сокращение цикла" value={`${fmt(scenario?.reductionPercent ?? 0)}%`} detail="На одну заявку" accent/>
          <Stat title="Доля ожидания" value={`${fmt(metrics.waitingPercentage)}%`} detail={isCsv ? "По завершённым заявкам CSV" : "По оценкам этапов"}/>
        </div>
        <div className="mt-5 grid gap-5 xl:grid-cols-[1.05fr_1fr]">
          <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
            <h2 className="text-xl font-bold">Карта этапов</h2>
            <p className="mt-2 text-xs text-slate-400">{isCsv ? "Средние времена по проверенным событиям" : "Плановые значения из конструктора"} · последовательная модель</p>
            <div className="mt-6 space-y-6">
              {steps.map(step => {
                const all = step.workMinutes + step.waitMinutes;
                return <div key={step.id}>
                  <div className="mb-2 flex justify-between gap-3 text-sm"><span>{step.name}</span><span className="font-semibold text-cyan-300">{fmt(all)} мин</span></div>
                  <div className="flex h-3 overflow-hidden rounded-full bg-white/10" style={{ width: `${all / maxStep * 100}%` }}>
                    <div className="h-full bg-cyan-400" style={{ width: `${all ? step.workMinutes / all * 100 : 0}%` }}/>
                    <div className="h-full flex-1 bg-orange-400"/>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Работа: {fmt(step.workMinutes)} · Ожидание: {fmt(step.waitMinutes)}</p>
                </div>;
              })}
            </div>
            <div className="mt-7 flex flex-wrap gap-6 border-t border-white/10 pt-5 text-sm">
              <span className="text-cyan-300">Работа: {fmt(metrics.workMinutes)} мин</span>
              <span className="text-orange-300">Ожидание: {fmt(metrics.waitMinutes)} мин</span>
            </div>
          </section>
          <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
            <h2 className="text-xl font-bold">Лаборатория сценариев</h2>
            <p className="mt-2 text-xs text-slate-400">Изменения влияют только на модель. Исходные данные в PostgreSQL не изменяются.</p>
            <label className="mt-5 block text-sm">Этап оптимизации
              <select value={chosenStage?.id ?? ""} onChange={e => setStageId(e.target.value)} className={control}>
                {steps.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {([
                ["monthlyCases", "Заявок в месяц", 1_000_000],
                ["hourlyRateRub", "Стоимость часа, ₽", 100_000_000],
                ["waitReductionPercent", "Сокращение ожидания, %", 100],
                ["workReductionPercent", "Сокращение работы, %", 100],
                ["realizablePercent", "Реализуемая доля, %", 100],
                ["monthlyOperatingCostRub", "Расходы/мес, ₽", 1_000_000_000],
                ["oneTimeCostRub", "Разовые расходы, ₽", 1_000_000_000],
              ] as const).map(([key, label, max]) => <label className="block text-xs text-slate-300" key={key}>{label}
                <input type="number" min={0} max={max} step={key === "monthlyCases" ? 1 : "any"}
                  value={settings[key]} onChange={e => changeNumber(key, e)} className={control}/>
              </label>)}
            </div>
            {!scenario && <p role="alert" className="mt-4 text-sm text-rose-300">Проверьте значения: диапазоны и число заявок должны быть корректны.</p>}
            {scenario && <div className="mt-5 grid grid-cols-2 gap-3">
              <Stat title="Ожидание / месяц" value={`${fmt(scenario.monthlyWaitingHoursAvoided)} ч`}/>
              <Stat title="Высвобождено работы" value={`${fmt(scenario.monthlyWorkingHoursFreed)} ч`}/>
              <Stat title="Условная экономия / мес" value={rub(scenario.estimatedMonthlyCashSavingRub)} accent/>
              <Stat title="Чистый эффект / мес" value={rub(scenario.estimatedNetMonthlyBenefitRub)}/>
            </div>}
            <p className="mt-4 text-xs leading-5 text-amber-200">Сокращение ожидания само по себе не экономит зарплату. Денежная оценка зависит от высвобождения рабочего времени и реализуемой доли.</p>
          </section>
        </div>
        {mode === "reports" && <section className="mt-6 rounded-2xl border border-white/10 bg-[#111b2d] p-6 print:border-0 print:p-0">
          <h2 className="text-xl font-bold">Экономическое заключение</h2>
          <p className="mt-3 text-sm text-slate-300">Процесс: <strong>{selected.name}</strong> · Источник: {isCsv ? "CSV (среднее по заявкам)" : "оценки этапов PostgreSQL"}.</p>
          {scenario && <div className="mt-4 space-y-2 text-sm text-slate-300">
            <p>Экономия ожидания: {fmt(scenario.monthlyWaitingHoursAvoided)} ч/мес; высвобождение активной работы: {fmt(scenario.monthlyWorkingHoursFreed)} ч/мес.</p>
            <p>Чистый эффект в первый месяц: {rub(scenario.estimatedFirstMonthBalanceRub)}; сценарная оценка за год: {rub(scenario.estimatedAnnualBalanceRub)}.</p>
            <p>Окупаемость: {scenario.paybackMonths == null ? "не определена при данных предположениях" : `${fmt(scenario.paybackMonths)} мес`}.</p>
          </div>}
          <div className="mt-5 flex flex-wrap gap-3 print:hidden">
            <button type="button" className={btn} onClick={exportReport} disabled={!scenario}>Скачать отчёт CSV</button>
            <button type="button" className={btn} onClick={() => window.print()}>Печать / PDF</button>
          </div>
          <p className="mt-4 text-xs text-slate-500">Прогноз количества заявок в месяц не равен количеству исторических заявок в CSV. Все финансовые показатели — сценарные оценки.</p>
        </section>}
        {mode === "dashboard" && <Link href="/cloud-reports" className="mt-5 inline-block rounded-xl border border-cyan-400/30 px-5 py-3 text-sm font-semibold text-cyan-300">Перейти к экономическому отчёту →</Link>}
      </>}
    </>}
  </CloudShell>;
}
