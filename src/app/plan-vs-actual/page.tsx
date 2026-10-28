"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CloudShell } from "@/components/cloud-shell";
import { createClient } from "@/lib/supabase/client";
import { listCloudProcesses } from "@/lib/cloud-editor";
import { datasetCompatible, loadCloudDataset } from "@/lib/cloud-datasets";
import { summarizeEvents } from "@/lib/event-analysis";
import { comparePlanToObserved, type PlanActualComparison } from "@/lib/plan-actual";
import type { BusinessProcess, ProcessStep } from "@/types/process";

const format = (value: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value);
const signed = (value: number) => `${value > 0 ? "+" : ""}${format(value)}`;
const percent = (value: number | null) => value === null ? "н/д" : `${signed(value)}%`;
const button = "rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40";
const input = "mt-2 w-full rounded-xl border border-white/20 bg-[#080d18] px-3 py-3 text-sm text-white";

const DEMO_PLANNED: ProcessStep[] = [
  { id: "plan-demo-1", name: "Получение заявки", workMinutes: 5, waitMinutes: 2 },
  { id: "plan-demo-2", name: "Проверка заявки", workMinutes: 10, waitMinutes: 26 },
];
const DEMO_OBSERVED: ProcessStep[] = [
  { id: "plan-demo-1", name: "Получение заявки", workMinutes: 5, waitMinutes: 2 },
  { id: "plan-demo-2", name: "Проверка заявки", workMinutes: 10, waitMinutes: 32 },
];

type View = {
  name: string;
  source: "demo" | "cloud";
  datasetName: string;
  importedAt: string;
  comparison: PlanActualComparison;
};

function demoView(): View {
  const comparison = comparePlanToObserved(DEMO_PLANNED, DEMO_OBSERVED, 3);
  if (!comparison) throw new Error("Invalid bundled demo data");
  return { name: "Обработка студенческой заявки — пример", source: "demo",
    datasetName: "СИНТЕТИЧЕСКИЕ CSV-СОБЫТИЯ", importedAt: "", comparison };
}

function csvCell(value: string | number) {
  const raw = String(value);
  const safe = /^[\s]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
function exportCsv(view: View) {
  const c = view.comparison;
  const rows: (string | number)[][] = [
    ["Friction X-Ray", "Plan vs CSV v1.9"],
    ["Процесс", view.name],
    ["Источник", view.source === "demo" ? "СИНТЕТИЧЕСКОЕ ДЕМО" : "CSV-журнал из PostgreSQL"],
    ["Файл журнала", view.datasetName],
    ["Заявок в выборке", c.caseCount],
    ["План: цикл, мин", c.plannedTotal], ["CSV: средний цикл, мин", c.observedTotal],
    ["Отклонение, мин", c.totalDelta], ["Отклонение, %", c.relativeDeltaPercent ?? "н/д"],
    ["Метод", "Плановые оценки против средних значений по записям журнала; причины отклонений не установлены"],
    [],
    ["Этап", "План работа", "CSV работа", "План ожидание", "CSV ожидание", "План всего", "CSV всего", "Δ работа", "Δ ожидание", "Δ всего", "Δ %"],
    ...c.rows.map(r => [r.name, r.plannedWork, r.observedWork, r.plannedWait, r.observedWait,
      r.plannedTotal, r.observedTotal, r.workDelta, r.waitDelta, r.totalDelta, r.relativeDeltaPercent ?? "н/д"]),
  ];
  const csv = "\uFEFF" + rows.map(row => row.map(csvCell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = "friction-xray-plan-vs-actual-v1.9.csv";
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Stat({ label, value, caption, emphasize = false }: { label: string; value: string; caption: string; emphasize?: boolean }) {
  return <div className="rounded-xl border border-white/10 bg-[#0c1424] p-4">
    <p className="text-xs text-slate-400">{label}</p>
    <p className={`mt-2 text-2xl font-bold ${emphasize ? "text-amber-300" : "text-cyan-200"}`}>{value}</p>
    <p className="mt-2 text-xs leading-5 text-slate-500">{caption}</p>
  </div>;
}

export default function PlanVsActualPage() {
  const supabase = useMemo(() => createClient(), []);
  const [view, setView] = useState<View | null>(() => demoView());
  const [cloud, setCloud] = useState<BusinessProcess[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("Открыто демонстрационное сравнение. Данные синтетические; база не меняется.");
  const [error, setError] = useState("");

  function resetDemo() {
    setView(demoView()); setError("");
    setStatus("Демонстрация восстановлена: план 43 мин; CSV 49 мин; отклонение +6 мин.");
  }

  async function readProcesses() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error("Войдите в аккаунт Supabase через /login.");
      const processes = await listCloudProcesses(supabase);
      setCloud(processes);
      setSelectedId(processes[0]?.id ?? "");
      setStatus(processes.length ? `Доступно процессов: ${processes.length}. Выберите процесс и проверьте сохранённый CSV.` : "Нет доступных процессов.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось загрузить список процессов.");
    } finally { setBusy(false); }
  }

  async function compareCloud() {
    if (busy || !selectedId) return;
    setBusy(true); setError(""); setView(null);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error("Войдите через /login.");
      // Re-check access to the process at analysis time rather than trusting an old UI list.
      const processes = await listCloudProcesses(supabase);
      const process = processes.find(p => p.id === selectedId);
      if (!process) throw new Error("Процесс недоступен текущему пользователю.");
      if (!process.steps?.length) throw new Error("В процессе отсутствуют этапы.");
      const dataset = await loadCloudDataset(supabase, process.id);
      if (!dataset) throw new Error("Для процесса нет сохранённого CSV. Импортируйте его в Центре данных CSV.");
      if (!datasetCompatible(process, dataset)) throw new Error("CSV не соответствует текущей версии этапов. Обновите журнал в Центре данных CSV.");
      const metrics = summarizeEvents(process.steps, dataset.entries);
      if (!metrics) throw new Error("CSV не содержит достаточно корректных событий для сравнения.");
      const comparison = comparePlanToObserved(process.steps, metrics.stageAverages, metrics.caseCount);
      if (!comparison) throw new Error("Не удалось согласовать этапы плана и CSV.");
      setView({ name: process.name, source: "cloud", datasetName: dataset.fileName,
        importedAt: dataset.importedAt, comparison });
      setStatus(`Загружены план и средние значения CSV по ${metrics.caseCount} заявкам. Ничего не сохранено в PostgreSQL.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сравнить план и CSV.");
    } finally { setBusy(false); }
  }

  return <CloudShell title="План и фактические данные CSV" eyebrow="FRICTION X-RAY · V1.9 · PLAN VS CSV" active="plan-vs-actual"
    description="Сравнение оценочных времен конструктора со средними временами из проверенного журнала — без записи в PostgreSQL."
    actions={<button type="button" className={button} onClick={resetDemo}>Сбросить демо</button>}>
    <div className="mt-5 rounded-xl border border-amber-400/30 bg-amber-400/5 p-4 text-sm leading-6 text-amber-200">
      <strong>Методика:</strong> план — оценки длительностей этапов; CSV — среднее по зарегистрированным заявкам. Если CSV демонстрационный, это не реальные производственные измерения. Отклонение не доказывает причину задержки и не равно экономии денег. Модель предполагает последовательное выполнение этапов.
    </div>
    <p role="status" aria-live="polite" className="mt-3 text-sm text-cyan-200">{status}</p>
    {error && <div role="alert" className="mt-3 rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</div>}

    <section className="mt-6 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
      <h2 className="text-xl font-bold">1. Источник сравнения</h2>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className={button} onClick={resetDemo} type="button">Демо (43 → 49 мин)</button>
        <button className={button} onClick={() => void readProcesses()} type="button" disabled={busy}>
          {busy ? "Загрузка..." : "Прочитать мои процессы из PostgreSQL"}
        </button>
      </div>
      {cloud.length > 0 && <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="min-w-[220px] flex-1 text-xs text-slate-400">Доступный процесс
          <select className={input} value={selectedId} onChange={e => setSelectedId(e.target.value)}>
            {cloud.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <button type="button" className={button} disabled={busy || !selectedId} onClick={() => void compareCloud()}>
          Сравнить план и сохранённый CSV
        </button>
      </div>}
      <p className="mt-3 text-xs leading-5 text-slate-400">Нет CSV у процесса? <Link href="/cloud-data" className="text-cyan-300 underline">Откройте Центр данных CSV</Link>, импортируйте журнал, затем вернитесь сюда.</p>
    </section>

    {view && <>
      <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold">2. Сводка сравнения</h2>
          <button type="button" className={button} onClick={() => exportCsv(view)}>Скачать сравнение CSV</button>
        </div>
        <div className="mt-4 text-sm text-slate-300">
          <p>Процесс: <strong className="text-white">{view.name}</strong></p>
          <p className="mt-1">Данные: {view.source === "demo" ? "синтетическая демонстрация" : "сохранённый журнал CSV в PostgreSQL"} ({view.datasetName})</p>
          <p className="mt-1">Количество заявок в выборке: {view.comparison.caseCount}</p>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="План: полный цикл" value={`${format(view.comparison.plannedTotal)} мин`} caption="Сумма оценок конструктора"/>
          <Stat label="CSV: средний цикл" value={`${format(view.comparison.observedTotal)} мин`} caption="Среднее по событиям журнала"/>
          <Stat label="Разница: CSV − план" value={`${signed(view.comparison.totalDelta)} мин`} caption="Положительно = дольше плана" emphasize/>
          <Stat label="Отклонение" value={percent(view.comparison.relativeDeltaPercent)} caption="Не вычисляется при нулевом плане"/>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Stat label="Δ работы" value={`${signed(view.comparison.workDelta)} мин`} caption="Изменение среднего рабочего времени"/>
          <Stat label="Δ ожидания" value={`${signed(view.comparison.waitDelta)} мин`} caption="Изменение среднего времени ожидания"/>
        </div>
        {view.comparison.largestDelay && <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-100">
          Наибольшее положительное отклонение: <strong>{view.comparison.largestDelay.name}</strong> — {signed(view.comparison.largestDelay.totalDelta)} мин. Это повод для проверки, а не доказательство причины.
        </p>}
      </section>
      <section className="mt-5 overflow-x-auto rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <h2 className="text-xl font-bold">3. Сравнение по этапам</h2>
        <table className="mt-4 w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-white/15 text-xs text-slate-400">
            <tr><th className="p-3">Этап</th><th className="p-3">План, мин</th><th className="p-3">CSV, мин</th><th className="p-3">Δ всего</th><th className="p-3">План ожид.</th><th className="p-3">CSV ожид.</th><th className="p-3">Δ ожид.</th><th className="p-3">Δ %</th></tr>
          </thead>
          <tbody>{view.comparison.rows.map(row => <tr key={row.id} className="border-b border-white/10">
            <td className="p-3 font-medium text-white">{row.name}</td>
            <td className="p-3">{format(row.plannedTotal)}</td><td className="p-3">{format(row.observedTotal)}</td>
            <td className={`p-3 font-semibold ${row.totalDelta > 0 ? "text-amber-300" : row.totalDelta < 0 ? "text-emerald-300" : "text-slate-300"}`}>{signed(row.totalDelta)}</td>
            <td className="p-3">{format(row.plannedWait)}</td><td className="p-3">{format(row.observedWait)}</td>
            <td className="p-3">{signed(row.waitDelta)}</td><td className="p-3">{percent(row.relativeDeltaPercent)}</td>
          </tr>)}</tbody>
        </table>
        <p className="mt-4 text-xs text-slate-500">Δ = среднее CSV − оценка плана. Положительное отклонение означает больше времени, отрицательное — меньше.</p>
      </section>
    </>}
  </CloudShell>;
}
