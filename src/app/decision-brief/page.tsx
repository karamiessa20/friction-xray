"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CloudShell } from "@/components/cloud-shell";
import { createClient } from "@/lib/supabase/client";
import { listCloudProcesses } from "@/lib/cloud-editor";
import { datasetCompatible, loadCloudDataset } from "@/lib/cloud-datasets";
import { summarizeEvents } from "@/lib/event-analysis";
import { buildDecisionBrief, DECISION_DEMO, type DecisionEvidence, type ScenarioBaseline } from "@/lib/decision-brief";
import { downloadDecisionBriefPdf } from "@/lib/decision-brief-pdf";
import type { BusinessProcess } from "@/types/process";

const fmt = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);
const plus = (n: number) => `${n > 0 ? "+" : ""}${fmt(n)}`;
const button = "rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40";
const input = "mt-2 w-full min-w-0 rounded-xl border border-white/20 bg-[#070e1d] px-3 py-3 text-sm text-white";

function csvEscape(value: string | number): string {
  const raw = String(value);
  const safe = /^[\s]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
function downloadCsv(rows: (string | number)[][]) {
  const content = "\uFEFF" + rows.map(row => row.map(csvEscape).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "friction-xray-decision-brief-v2.0.csv";
  document.body.appendChild(anchor);
  anchor.click(); anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Tile({ label, value, details, accent = "cyan" }: { label: string; value: string; details: string; accent?: "cyan" | "amber" | "green" }) {
  const color = accent === "amber" ? "text-amber-300" : accent === "green" ? "text-emerald-300" : "text-cyan-200";
  return <div className="rounded-2xl border border-white/10 bg-[#0c1729] p-5">
    <p className="text-xs uppercase tracking-wider text-slate-400">{label}</p>
    <p className={`mt-3 text-3xl font-extrabold tracking-tight ${color}`}>{value}</p>
    <p className="mt-2 text-xs leading-5 text-slate-400">{details}</p>
  </div>;
}

export default function DecisionBriefPage() {
  const supabase = useMemo(() => createClient(), []);
  const [evidence, setEvidence] = useState<DecisionEvidence>(DECISION_DEMO);
  const [baseline, setBaseline] = useState<ScenarioBaseline>("observed");
  const [stageId, setStageId] = useState<string | undefined>();
  const [reduction, setReduction] = useState(50);
  const [cloud, setCloud] = useState<BusinessProcess[]>([]);
  const [selectedCloudId, setSelectedCloudId] = useState("");
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [message, setMessage] = useState("Открыта синтетическая демонстрация. Все результаты — модель, не внедрение.");
  const [error, setError] = useState("");
  const brief = useMemo(() => buildDecisionBrief(evidence, { baseline, selectedStageId: stageId, reductionPercent: reduction }), [evidence, baseline, stageId, reduction]);
  const csvAvailable = Boolean(evidence.observed);
  const topRows = brief?.analysis.ranked ?? [];
  const maxWait = Math.max(0, ...topRows.map(row => row.waitMinutes));

  function resetDemo() {
    setEvidence(DECISION_DEMO);
    setBaseline("observed");
    setStageId(undefined);
    setReduction(50);
    setError("");
    setMessage("Демо: план 43 мин, синтетический CSV 49 мин, сценарий по наблюдаемому ожиданию: 49 → 33 мин.");
  }

  async function readCloud() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error("Для чтения PostgreSQL войдите через страницу /login.");
      const processes = await listCloudProcesses(supabase);
      setCloud(processes);
      setSelectedCloudId(processes[0]?.id ?? "");
      setMessage(processes.length ? `Доступно процессов: ${processes.length}. Выберите процесс и нажмите «Сформировать записку».` : "Нет доступных процессов для текущего пользователя.");
    } catch (e) { setError(e instanceof Error ? e.message : "Ошибка чтения списка процессов."); }
    finally { setBusy(false); }
  }

  async function analyzeCloud() {
    if (busy || !selectedCloudId) return;
    setBusy(true); setError("");
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error("Для чтения PostgreSQL войдите через /login.");
      // Re-check access at execution time, rather than trusting an earlier dropdown selection.
      const processes = await listCloudProcesses(supabase);
      const process = processes.find(p => p.id === selectedCloudId);
      if (!process) throw new Error("Процесс больше не доступен этому пользователю.");
      if (!process.steps?.length) throw new Error("У выбранного процесса нет этапов.");
      const dataset = await loadCloudDataset(supabase, process.id);
      let newEvidence: DecisionEvidence;
      if (dataset) {
        if (!datasetCompatible(process, dataset)) throw new Error("Сохранённый CSV устарел или не соответствует этапам процесса. Обновите журнал в Центре данных CSV.");
        const metrics = summarizeEvents(process.steps, dataset.entries);
        if (!metrics || metrics.caseCount < 1) throw new Error("Журнал CSV не содержит корректных событий для анализа.");
        newEvidence = {
          processName: process.name, origin: "cloud",
          planned: process.steps.map(step => ({ ...step })),
          observed: metrics.stageAverages.map(step => ({ ...step })),
          caseCount: metrics.caseCount,
          datasetName: dataset.fileName, importedAt: dataset.importedAt,
        };
      } else {
        newEvidence = { processName: process.name, origin: "cloud", planned: process.steps.map(step => ({ ...step })) };
      }
      const probe = buildDecisionBrief(newEvidence, { baseline: dataset ? "observed" : "planned", reductionPercent: 50 });
      if (!probe) throw new Error("Данные процесса не прошли проверку продолжительностей и этапов.");
      setEvidence(newEvidence);
      setBaseline(dataset ? "observed" : "planned");
      setStageId(undefined);
      setReduction(50);
      setMessage(dataset
        ? `Загружены план и средние значения CSV по ${newEvidence.caseCount} заявкам. Вычисления выполнены локально; PostgreSQL не изменён.`
        : "CSV у процесса не найден. Используются только плановые оценки. Это не фактические наблюдения.");
    } catch (e) { setError(e instanceof Error ? e.message : "Не удалось построить записку."); }
    finally { setBusy(false); }
  }

  async function exportPdf() {
    if (!brief || pdfBusy) return;
    setPdfBusy(true); setError("");
    try {
      await downloadDecisionBriefPdf(brief);
      setMessage("PDF подготовлен по текущей выбранной базе и гипотезе. PostgreSQL не изменён.");
    } catch (e) { setError(e instanceof Error ? `Ошибка PDF: ${e.message}` : "Ошибка создания PDF."); }
    finally { setPdfBusy(false); }
  }

  function exportCsv() {
    if (!brief) return;
    const c = brief.comparison;
    const rows: (string | number)[][] = [
      ["Friction X-Ray", "Decision Brief v2.0"],
      ["Процесс", evidence.processName],
      ["Источник", evidence.origin === "demo" ? "СИНТЕТИЧЕСКОЕ ДЕМО" : "PostgreSQL"],
      ["CSV-файл", evidence.datasetName ?? "нет"],
      ["Заявок", c?.caseCount ?? "нет CSV"],
      ["База сценария", baseline === "observed" ? "CSV: среднее" : "ПЛАН: оценка"],
      ["Плановый цикл", brief.planned.baselineCycleMinutes],
      ["CSV средний цикл", c?.observedTotal ?? "н/д"],
      ["Отклонение CSV − план", c?.totalDelta ?? "н/д"],
      ["Цикл сценария до", brief.analysis.baselineCycleMinutes],
      ["Цикл сценария после", brief.scenario.afterMinutes],
      ["Этап сценария", brief.selected.name],
      ["Гипотетическое сокращение ожидания, %", brief.scenario.reductionPercent],
      ["Гипотетическое улучшение цикла, %", brief.scenario.improvementPercent],
      ["Ограничение", "Оценки и средние из CSV; сценарий — предположение, а не доказанная экономия или установленная причина"],
      [],
      ["Этап", "Работа базовая", "Ожидание базовое", "Ранг по ожиданию", "Доля ожидания в общем ожидании, %"],
      ...brief.analysis.ranked.map((s, i) => [s.name, s.workMinutes, s.waitMinutes, i + 1, s.waitingSharePercent]),
      [], ["Сокращение ожидания", "Цикл после", "Улучшение цикла, %"],
      ...brief.alternatives.map(a => [a.reductionPercent, a.afterMinutes, a.improvementPercent]),
    ];
    if (c) rows.push([], ["Этап", "План всего", "CSV всего", "Δ всего", "План ожидание", "CSV ожидание", "Δ ожидание"],
      ...c.rows.map(r => [r.name, r.plannedTotal, r.observedTotal, r.totalDelta, r.plannedWait, r.observedWait, r.waitDelta]));
    downloadCsv(rows);
    setMessage("CSV записки экспортирован локально, без изменений в PostgreSQL.");
  }

  return <CloudShell title="Аналитическая записка" eyebrow="FRICTION X-RAY · V2.0 · DECISION BRIEF" active="decision-brief"
    description="План → зарегистрированные события → узкие места → проверяемый сценарий → единый отчёт."
    actions={<button type="button" className={button} onClick={resetDemo}>Сбросить демо</button>}>
    <div className="mt-5 rounded-2xl border border-cyan-400/20 bg-gradient-to-r from-[#102338] via-[#14233b] to-[#11192a] p-5 md:p-7">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">FROM EVIDENCE TO DECISION</p>
      <h2 className="mt-3 text-2xl font-bold leading-tight md:text-3xl">Одно решение. Вся цепочка аргументов.</h2>
      <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-300">Сравните оценочный план с выборкой CSV, определите приоритет задержек и проверьте, как меняется длительность цикла при выбранном допущении. Это прозрачная модель, не автоматический ИИ.</p>
      <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-200">
        {['ПЛАН', 'CSV (если доступен)', 'РЕЙТИНГ', 'СЦЕНАРИЙ', 'PDF'].map((word, i) =>
          <span key={word} className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5">{i + 1}. {word}</span>)}
      </div>
    </div>
    <div className="mt-4 rounded-xl border border-amber-400/25 bg-amber-400/5 p-4 text-sm leading-6 text-amber-100">
      <strong>Методика:</strong> план — оценки; CSV — среднее по зарегистрированным заявкам; сокращение ожидания — гипотеза, а не результат внедрения. Самое длительное ожидание не доказывает причину. Этапы считаются последовательными. Денежная экономия здесь не рассчитывается.
    </div>
    <p className="mt-4 text-sm text-cyan-200" role="status" aria-live="polite">{message}</p>
    {error && <p className="mt-3 rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-sm text-rose-200" role="alert">{error}</p>}

    <section className="mt-6 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
      <h2 className="text-xl font-bold">1. Выберите источник доказательств</h2>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={button} onClick={resetDemo}>Демо: план 43 / CSV 49 мин</button>
        <button type="button" className={button} disabled={busy} onClick={() => void readCloud()}>{busy ? "Чтение PostgreSQL..." : "Прочитать мои процессы из PostgreSQL"}</button>
      </div>
      {cloud.length > 0 && <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="min-w-[220px] flex-1 text-xs text-slate-300">Доступный процесс
          <select className={input} value={selectedCloudId} onChange={event => setSelectedCloudId(event.target.value)}>
            {cloud.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <button className={button} type="button" disabled={busy || !selectedCloudId} onClick={() => void analyzeCloud()}>Сформировать записку</button>
      </div>}
      <div className="mt-5 grid gap-2 text-sm text-slate-300">
        <p>Процесс: <strong className="text-white">{evidence.processName}</strong></p>
        <p>Происхождение: {evidence.origin === "demo" ? "СИНТЕТИЧЕСКИЕ ДАННЫЕ — только пример" : "PostgreSQL, доступный текущему пользователю"}</p>
        <p>CSV: {csvAvailable ? `${evidence.datasetName ?? "журнал"}; ${evidence.caseCount} заявок` : "не найден — расчёт только по плану"}</p>
      </div>
    </section>

    {brief ? <>
      <section className="mt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold">2. Что показали данные?</h2>
          <span className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-400">Сравнение оценок и среднего CSV</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Tile label="План" value={`${fmt(brief.planned.baselineCycleMinutes)} мин`} details="Сумма оценочных времен"/>
          <Tile label="Среднее CSV" value={brief.comparison ? `${fmt(brief.comparison.observedTotal)} мин` : "н/д"} details={brief.comparison ? `Выборка: ${brief.comparison.caseCount} заявок` : "CSV для процесса отсутствует"}/>
          <Tile label="Отклонение" value={brief.comparison ? `${plus(brief.comparison.totalDelta)} мин` : "н/д"} details="CSV − план; причина не установлена" accent="amber"/>
          <Tile label="Ожидание в базе" value={`${fmt(brief.analysis.totalWaitMinutes)} мин`} details={baseline === "observed" ? "Среднее ожидание CSV" : "Оценка ожидания по плану"}/>
        </div>
      </section>

      <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <h2 className="text-xl font-bold">3. Какую базу брать для решения?</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          <label className={`cursor-pointer rounded-xl border p-4 text-sm ${baseline === "planned" ? "border-cyan-400 bg-cyan-400/10" : "border-white/15"}`}>
            <input type="radio" name="baseline" className="mr-2 accent-cyan-400" checked={baseline === "planned"} onChange={() => { setBaseline("planned"); setStageId(undefined); }}/> Плановые оценки
          </label>
          <label className={`rounded-xl border p-4 text-sm ${!csvAvailable ? "cursor-not-allowed opacity-40" : "cursor-pointer"} ${baseline === "observed" ? "border-cyan-400 bg-cyan-400/10" : "border-white/15"}`}>
            <input type="radio" name="baseline" className="mr-2 accent-cyan-400" disabled={!csvAvailable} checked={baseline === "observed"} onChange={() => { setBaseline("observed"); setStageId(undefined); }}/> Среднее CSV
          </label>
        </div>
        <p className="mt-3 text-sm text-slate-400">Рейтинг и сценарий пересчитываются на выбранной базе. План и CSV не смешиваются в одной продолжительности.</p>
      </section>

      <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <h2 className="text-xl font-bold">4. Где главный кандидат на улучшение?</h2>
        <p className="mt-2 text-sm leading-6 text-slate-400">Рейтинг по времени ожидания. Выберите любой этап для проверки, а не только первую строку.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[650px] text-left text-sm">
            <thead className="border-b border-white/15 text-xs text-slate-400"><tr>
              <th className="p-3">Приоритет</th><th className="p-3">Этап</th><th className="p-3">Ожидание</th><th className="p-3">Доля ожидания</th><th className="p-3">Выбор</th>
            </tr></thead>
            <tbody>{topRows.map((row, i) => <tr key={row.id} className={`border-b border-white/10 ${brief.selected.id === row.id ? "bg-cyan-400/5" : ""}`}>
              <td className="p-3 text-cyan-200">#{i + 1}</td>
              <td className="p-3 font-medium">{row.name}</td>
              <td className="p-3"><span className="font-bold">{fmt(row.waitMinutes)} мин</span><div className="mt-2 h-1.5 w-24 overflow-hidden rounded-full bg-slate-700"><div className="h-full bg-amber-400" style={{ width: `${maxWait > 0 ? row.waitMinutes / maxWait * 100 : 0}%` }}/></div></td>
              <td className="p-3">{fmt(row.waitingSharePercent)}%</td>
              <td className="p-3"><button type="button" className={`${button} ${brief.selected.id === row.id ? "border-cyan-400 text-cyan-200" : ""}`} onClick={() => setStageId(row.id)}>{brief.selected.id === row.id ? "Выбран" : "Проверить"}</button></td>
            </tr>)}</tbody>
          </table>
        </div>
        <p className="mt-4 rounded-xl border border-white/10 bg-[#0a1221] p-4 text-sm text-slate-300">Гипотеза для проверки: <strong className="text-white">{brief.selected.recommendation}</strong></p>
      </section>

      <section className="mt-5 rounded-2xl border border-cyan-400/20 bg-[#111b2d] p-5">
        <h2 className="text-xl font-bold">5. Что будет, если уменьшить ожидание?</h2>
        <p className="mt-2 text-sm text-slate-400">Выбран этап: <strong className="text-white">{brief.selected.name}</strong>. Изменение применяется только к его ожиданию.</p>
        <label className="mt-6 block text-sm">Гипотеза сокращения ожидания: <strong className="text-cyan-200">{reduction}%</strong>
          <input type="range" min={0} max={100} step={5} value={reduction} onChange={event => setReduction(Number(event.target.value))} className="mt-3 w-full accent-cyan-400"/>
        </label>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <Tile label="Цикл до" value={`${fmt(brief.analysis.baselineCycleMinutes)} мин`} details={baseline === "observed" ? "База: среднее CSV" : "База: оценочный план"}/>
          <Tile label="Цикл после" value={`${fmt(brief.scenario.afterMinutes)} мин`} details="Моделируемый результат" accent="green"/>
          <Tile label="Гипотетическое улучшение" value={`${fmt(brief.scenario.improvementPercent)}%`} details={`${fmt(brief.scenario.savedMinutes)} мин на один цикл`} accent="green"/>
        </div>
        <div className="mt-5 overflow-x-auto">
          <table className="min-w-[420px] w-full text-left text-sm"><thead className="border-b border-white/10 text-slate-400"><tr><th className="p-3">Сокращение ожидания</th><th className="p-3">Цикл после</th><th className="p-3">Улучшение</th></tr></thead>
            <tbody>{brief.alternatives.map(a => <tr key={a.reductionPercent} className="border-b border-white/10"><td className="p-3">{a.reductionPercent}%</td><td className="p-3">{fmt(a.afterMinutes)} мин</td><td className="p-3 text-emerald-300">{fmt(a.improvementPercent)}%</td></tr>)}</tbody>
          </table>
        </div>
      </section>

      {brief.comparison && <section className="mt-5 overflow-x-auto rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <h2 className="text-xl font-bold">6. Чем отличаются этапы от плана?</h2>
        <table className="mt-4 min-w-[650px] w-full text-left text-sm"><thead className="border-b border-white/10 text-slate-400"><tr><th className="p-3">Этап</th><th className="p-3">План</th><th className="p-3">CSV</th><th className="p-3">Δ всего</th><th className="p-3">Δ ожидание</th></tr></thead>
          <tbody>{brief.comparison.rows.map(row => <tr key={row.id} className="border-b border-white/10"><td className="p-3 font-medium">{row.name}</td><td className="p-3">{fmt(row.plannedTotal)}</td><td className="p-3">{fmt(row.observedTotal)}</td><td className={`p-3 ${row.totalDelta > 0 ? "text-amber-300" : "text-emerald-300"}`}>{plus(row.totalDelta)}</td><td className="p-3">{plus(row.waitDelta)}</td></tr>)}</tbody>
        </table>
      </section>}

      <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <h2 className="text-xl font-bold">7. Подготовьте единый отчёт</h2>
        <p className="mt-2 text-sm leading-6 text-slate-400">В отчёт попадут исходный процесс, статус CSV, рейтинг, выбранный этап, пять вариантов сценария и методические ограничения. Данные не отправляются на сторонний сервис PDF.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className={`${button} border-cyan-400/50 bg-cyan-400/10 text-cyan-100`} disabled={pdfBusy} onClick={() => void exportPdf()}>{pdfBusy ? "Создаётся PDF..." : "Скачать единый PDF"}</button>
          <button type="button" className={button} onClick={exportCsv}>Скачать доказательства CSV</button>
          <Link href="/scenario-lab" className={button}>Открыть лабораторию сценариев</Link>
        </div>
        <p className="mt-4 text-xs leading-6 text-slate-500">Все действия на этой странице — чтение или локальная обработка. Изменения в PostgreSQL не записываются. Модель не устанавливает причинно-следственную связь и не подтверждает денежную прибыль.</p>
      </section>
    </> : <div role="alert" className="mt-6 rounded-xl border border-rose-400/30 bg-rose-400/10 p-4 text-rose-200">Невозможно построить записку из выбранных данных. Проверьте длительности и соответствие этапов CSV.</div>}
  </CloudShell>;
}
