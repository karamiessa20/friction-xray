"use client";

import { useMemo, useState } from "react";
import { CloudShell } from "@/components/cloud-shell";
import { createClient } from "@/lib/supabase/client";
import { listCloudProcesses } from "@/lib/cloud-editor";
import { datasetCompatible, loadCloudDataset } from "@/lib/cloud-datasets";
import { summarizeEvents } from "@/lib/event-analysis";
import { buildDecisionBrief, DECISION_DEMO, type DecisionEvidence, type ScenarioBaseline } from "@/lib/decision-brief";
import { calculateEconomicImpact, ECONOMIC_DEMO_ASSUMPTIONS, type EconomicAssumptions } from "@/lib/economic-intelligence";
import { downloadEconomicPdf } from "@/lib/economic-intelligence-pdf";
import type { BusinessProcess } from "@/types/process";

const fmt = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);
const rub = (n: number) => `${fmt(n)} ₽`;
const signedRub = (n: number) => `${n > 0 ? "+" : ""}${rub(n)}`;
const button = "rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed";
const input = "mt-2 w-full min-w-0 rounded-xl border border-white/20 bg-[#070e1d] px-3 py-2.5 text-sm text-white";
function Tile({ label, value, note, accent = "cyan" }: { label: string; value: string; note: string; accent?: "cyan" | "green" | "amber" }) {
  return <div className="rounded-2xl border border-white/10 bg-[#0d192b] p-5">
    <p className="text-xs text-slate-400">{label}</p>
    <p className={`mt-3 text-2xl font-bold ${accent === "green" ? "text-emerald-300" : accent === "amber" ? "text-amber-300" : "text-cyan-200"}`}>{value}</p>
    <p className="mt-2 text-xs leading-5 text-slate-400">{note}</p>
  </div>;
}
function csvEscape(value: string | number): string {
  const raw = String(value);
  const safe = /^[\s]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
function saveCsv(rows: (string | number)[][]): void {
  const content = "\uFEFF" + rows.map(r => r.map(csvEscape).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = "friction-xray-economic-intelligence-v2.2.csv";
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function EconomicIntelligencePage() {
  const supabase = useMemo(() => createClient(), []);
  const [evidence, setEvidence] = useState<DecisionEvidence>(DECISION_DEMO);
  const [baseline, setBaseline] = useState<ScenarioBaseline>("observed");
  const [stageId, setStageId] = useState<string | undefined>();
  const [waitReduction, setWaitReduction] = useState(50);
  const [assumptions, setAssumptions] = useState<EconomicAssumptions>({ ...ECONOMIC_DEMO_ASSUMPTIONS });
  const [cloud, setCloud] = useState<BusinessProcess[]>([]);
  const [selectedCloudId, setSelectedCloudId] = useState("");
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("Открыты синтетические данные и учебные экономические допущения. Это не подтверждённая выгода.");
  const brief = useMemo(() => buildDecisionBrief(evidence, { baseline, selectedStageId: stageId, reductionPercent: waitReduction }), [evidence, baseline, stageId, waitReduction]);
  const impact = useMemo(() => brief ? calculateEconomicImpact(brief, assumptions) : null, [brief, assumptions]);
  const observedAvailable = Boolean(evidence.observed);
  function update(key: keyof EconomicAssumptions, value: number) {
    setAssumptions(old => ({ ...old, [key]: value }));
  }
  function resetDemo() {
    setEvidence(DECISION_DEMO); setBaseline("observed"); setStageId(undefined);
    setWaitReduction(50); setAssumptions({ ...ECONOMIC_DEMO_ASSUMPTIONS });
    setError(""); setMessage("Демо восстановлено: CSV 49 мин, ожидание −50%, работа −20%. Все цены и эффекты — синтетические допущения.");
  }
  async function readCloud() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error("Войдите через /login, чтобы читать PostgreSQL.");
      const rows = await listCloudProcesses(supabase);
      setCloud(rows); setSelectedCloudId(rows[0]?.id ?? "");
      setMessage(rows.length ? `Доступно процессов: ${rows.length}. Выберите процесс и нажмите «Рассчитать».` : "Для вашего пользователя нет доступных процессов.");
    } catch (e) { setError(e instanceof Error ? e.message : "Не удалось прочитать процессы."); }
    finally { setBusy(false); }
  }
  async function analyzeCloud() {
    if (busy || !selectedCloudId) return;
    setBusy(true); setError("");
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error("Необходимо войти через /login.");
      // Access is checked again immediately before fetching a saved dataset.
      const authorized = await listCloudProcesses(supabase);
      const process = authorized.find(p => p.id === selectedCloudId);
      if (!process) throw new Error("У вас больше нет доступа к этому процессу.");
      if (!process.steps?.length) throw new Error("У выбранного процесса нет этапов.");
      const dataset = await loadCloudDataset(supabase, process.id);
      let candidate: DecisionEvidence;
      if (dataset) {
        if (!datasetCompatible(process, dataset)) throw new Error("CSV не соответствует текущим этапам. Обновите журнал в Центре данных CSV.");
        const metrics = summarizeEvents(process.steps, dataset.entries);
        if (!metrics || metrics.caseCount < 1) throw new Error("Недостаточно корректных данных CSV для анализа.");
        candidate = {
          processName: process.name, origin: "cloud", planned: process.steps.map(step => ({ ...step })),
          observed: metrics.stageAverages.map(step => ({ ...step })),
          caseCount: metrics.caseCount, datasetName: dataset.fileName, importedAt: dataset.importedAt,
        };
      } else {
        candidate = { processName: process.name, origin: "cloud", planned: process.steps.map(step => ({ ...step })) };
      }
      if (!buildDecisionBrief(candidate, { baseline: dataset ? "observed" : "planned", reductionPercent: 50 }))
        throw new Error("Ошибка проверки исходных данных. Ничего не изменено.");
      setEvidence(candidate); setBaseline(dataset ? "observed" : "planned"); setStageId(undefined); setWaitReduction(50);
      setMessage(dataset
        ? `Загружены средние значения CSV (${candidate.caseCount} заявок). Экономические параметры по-прежнему ваши гипотезы; PostgreSQL не изменён.`
        : "CSV отсутствует: доступны только плановые оценки. Экономические параметры остаются гипотезами.");
    } catch (e) { setError(e instanceof Error ? e.message : "Не удалось рассчитать экономическую оценку."); }
    finally { setBusy(false); }
  }
  async function pdf() {
    if (!impact || pdfBusy) return;
    setPdfBusy(true); setError("");
    try { await downloadEconomicPdf(impact); setMessage("PDF сформирован локально. Данные PostgreSQL не изменены."); }
    catch (e) { setError(e instanceof Error ? `Ошибка PDF: ${e.message}` : "Ошибка создания PDF."); }
    finally { setPdfBusy(false); }
  }
  function csv() {
    if (!impact) return;
    const x = impact;
    saveCsv([
      ["Friction X-Ray", "Economic Intelligence v2.2"],
      ["Процесс", x.processName], ["Источник", x.origin === "demo" ? "СИНТЕТИЧЕСКИЙ ПРИМЕР" : "PostgreSQL"],
      ["База", x.basis === "observed" ? "Среднее CSV" : "План"],
      ["Целевой этап", x.stageName], ["Заявок в месяц (предположение)", x.monthlyCases],
      ["Сокращение ожидания (%)", x.waitReductionPercent], ["Сокращение работы (%)", x.workReductionPercent],
      ["Длительность до (мин)", x.baselineCycleMinutes], ["Длительность после (мин)", x.afterCycleMinutes],
      ["Часов сокращения цикла в месяц (не рабочие часы)", x.monthlyCycleHoursSaved],
      ["Рабочая ёмкость (ч/мес)", x.monthlyWorkCapacityHours], ["Доля реализации (%)", x.realizablePercent],
      ["Расчётная цена часа (руб)", x.hourlyLaborCostRub], ["Потенциальная месячная выгода (руб)", x.estimatedGrossMonthlyRub],
      ["Дополнительные расходы в месяц (руб)", x.monthlyOperatingCostRub],
      ["Операционный эффект (руб/мес)", x.netMonthlyOperatingRub],
      ["Разовые затраты (руб)", x.oneTimeImplementationCostRub],
      ["Эффект за 12 месяцев (руб)", x.annualNetRub],
      ["ROI за 12 месяцев (%)", x.annualRoiPercent ?? "не рассчитывается"],
      ["Срок окупаемости (мес)", x.paybackMonths ?? "не достигается"],
      ["Ограничение", "Время ожидания не означает экономию зарплаты; деньги являются условной гипотезой, не подтверждённой прибылью"],
      [], ["Реализуемая доля (%)", "Выгода в месяц", "Чистый операционный эффект", "Окупаемость (мес)"],
      ...x.sensitivity.map(s => [s.realizablePercent, s.estimatedGrossMonthlyRub, s.netMonthlyOperatingRub, s.paybackMonths ?? "не достигается"]),
    ]);
    setMessage("CSV экономического сценария скачан локально. PostgreSQL не изменён.");
  }
  return <CloudShell title="Экономический эффект" eyebrow="FRICTION X-RAY · V2.2 · ECONOMIC INTELLIGENCE" active="economic-intelligence"
    description="От времени процесса к проверяемой модели выгоды, затрат и окупаемости."
    actions={<button type="button" className={button} onClick={resetDemo}>Сбросить демо</button>}>
    <div className="mt-5 rounded-2xl border border-amber-400/30 bg-amber-400/5 p-5 text-sm leading-6 text-amber-200">
      <strong>Важное различие.</strong> Сокращение ожидания уменьшает время прохождения заявки, но <strong>не считается прямой экономией оплаты труда</strong>.
      Денежный эффект возникает в модели только из сокращения активной работы и заданной реализуемой доли. Все суммы — предположения до проверки реальными расходами.
    </div>
    <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5 md:p-6">
      <h2 className="text-xl font-bold">1. Источник данных</h2>
      <p className="mt-2 text-sm text-slate-400">Используйте демо или загрузите доступный процесс. CSV представляет средние записи, а не доказательство причин задержек.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={button} onClick={resetDemo}>Демо: план 43 / CSV 49 мин</button>
        <button type="button" className={button} onClick={readCloud} disabled={busy}>{busy ? "Чтение…" : "Прочитать мои процессы из PostgreSQL"}</button>
      </div>
      {cloud.length > 0 && <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="min-w-[230px] flex-1 text-sm">Доступный процесс
          <select className={input} value={selectedCloudId} onChange={e => setSelectedCloudId(e.target.value)}>
            {cloud.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <button type="button" className={button} disabled={busy || !selectedCloudId} onClick={analyzeCloud}>Рассчитать</button>
      </div>}
      <p className="mt-4 text-xs leading-6 text-slate-400">Процесс: <strong className="text-slate-100">{evidence.processName}</strong></p>
      <p className="text-xs text-slate-400">Источник: {evidence.origin === "demo" ? "СИНТЕТИЧЕСКИЙ ПРИМЕР" : "PostgreSQL"}; CSV: {observedAvailable ? `${evidence.datasetName ?? "журнал"}, ${evidence.caseCount} заявок` : "нет"}</p>
      {message && <p role="status" className="mt-3 rounded-lg bg-cyan-400/5 px-3 py-2 text-sm text-cyan-200">{message}</p>}
      {error && <p role="alert" className="mt-3 rounded-lg border border-rose-400/30 bg-rose-400/5 px-3 py-2 text-sm text-rose-200">{error}</p>}
    </section>
    <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5 md:p-6">
      <h2 className="text-xl font-bold">2. База и этап анализа</h2>
      <div className="mt-4 flex flex-wrap gap-3">
        <label className="text-sm"><input type="radio" name="economic-baseline" className="mr-2 accent-cyan-400" checked={baseline === "planned"} onChange={() => { setBaseline("planned"); setStageId(undefined); }}/> Плановые оценки</label>
        <label className={`text-sm ${!observedAvailable ? "opacity-40" : ""}`}><input type="radio" name="economic-baseline" className="mr-2 accent-cyan-400" disabled={!observedAvailable} checked={baseline === "observed"} onChange={() => { setBaseline("observed"); setStageId(undefined); }}/> Среднее CSV</label>
      </div>
      {brief && <div className="mt-4 grid gap-4 md:grid-cols-2">
        <label className="text-sm">Целевой этап
          <select className={input} value={brief.selected.id} onChange={e => setStageId(e.target.value)}>
            {brief.analysis.ranked.map(s => <option key={s.id} value={s.id}>{s.name} · ожидание {fmt(s.waitMinutes)} мин · работа {fmt(s.workMinutes)} мин</option>)}
          </select>
        </label>
        <div className="text-sm"><label htmlFor="fx-wait">Сокращение ожидания: <strong className="text-cyan-200">{waitReduction}%</strong></label>
          <input id="fx-wait" type="range" min="0" max="100" step="5" className="mt-4 w-full accent-cyan-400" value={waitReduction} onChange={e => setWaitReduction(Number(e.target.value))}/>
        </div>
      </div>}
    </section>
    <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5 md:p-6">
      <h2 className="text-xl font-bold">3. Экономические допущения</h2>
      <p className="mt-2 text-sm leading-6 text-slate-400">Параметры вводятся вручную; программа не извлекает затраты из PostgreSQL и не утверждает, что организация действительно получила экономию.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {([
          ["monthlyCases", "Заявок в месяц", 1, 1000000, 1],
          ["workReductionPercent", "Сокращение активной работы, %", 0, 100, 5],
          ["hourlyLaborCostRub", "Стоимость оплачиваемого часа, ₽", 0, 1000000, 50],
          ["realizablePercent", "Реализуемая доля рабочей ёмкости, %", 0, 100, 5],
          ["monthlyOperatingCostRub", "Дополнительные расходы в месяц, ₽", 0, 1000000000, 100],
          ["oneTimeImplementationCostRub", "Разовые затраты на внедрение, ₽", 0, 1000000000, 500],
        ] as const).map(([key, label, min, max, step]) => <label key={key} className="text-sm text-slate-300">{label}
          <input aria-label={label} className={input} type="number" min={min} max={max} step={step} value={assumptions[key]} onChange={e => update(key, Number(e.target.value))}/>
        </label>)}
      </div>
    </section>
    {!impact ? <div className="mt-5 rounded-xl border border-rose-400/30 bg-rose-400/5 p-5 text-rose-200">Неверные параметры расчёта или данные процесса. Проверьте значения, числа не должны быть отрицательными.</div> : <>
      <section className="mt-5">
        <h2 className="mb-3 text-xl font-bold">4. Что улучшится во времени?</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Tile label="Цикл до" value={`${fmt(impact.baselineCycleMinutes)} мин`} note={baseline === "observed" ? "Средние данные CSV" : "Плановая оценка"}/>
          <Tile label="Цикл после" value={`${fmt(impact.afterCycleMinutes)} мин`} note="Гипотетический сценарий" accent="green"/>
          <Tile label="Ожидание: мин/заявку" value={`${fmt(impact.waitMinutesSavedPerCase)} мин`} note="Время ожидания не является зарплатной экономией" accent="amber"/>
          <Tile label="Работа: мин/заявку" value={`${fmt(impact.workMinutesSavedPerCase)} мин`} note="Предположительное сокращение активной работы"/>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Tile label="Сокращённое время прохождения заявок в месяц" value={`${fmt(impact.monthlyCycleHoursSaved)} ч`} note="Суммарное время цикла, включая ожидание"/>
          <Tile label="Высвобождаемая рабочая ёмкость в месяц" value={`${fmt(impact.monthlyWorkCapacityHours)} ч`} note="Из сокращения активной работы; не фактическая экономия ФОТ"/>
        </div>
      </section>
      <section className="mt-5">
        <h2 className="mb-3 text-xl font-bold">5. Каков условный финансовый эффект?</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Tile label="Оценочная месячная выгода" value={rub(impact.estimatedGrossMonthlyRub)} note="Монетизируемые часы × условная стоимость часа" accent="green"/>
          <Tile label="Чистый месячный операционный эффект" value={signedRub(impact.netMonthlyOperatingRub)} note="За вычетом дополнительных регулярных расходов" accent={impact.netMonthlyOperatingRub >= 0 ? "green" : "amber"}/>
          <Tile label="Чистый эффект за 12 месяцев" value={signedRub(impact.annualNetRub)} note="12 × месячный эффект − разовые затраты" accent={impact.annualNetRub >= 0 ? "green" : "amber"}/>
          <Tile label="Срок окупаемости" value={impact.paybackMonths === null ? "Не достигается" : `${fmt(impact.paybackMonths)} мес`} note={impact.paybackMonths === null ? "Месячный эффект неположителен" : "Если предположения реализуются"}/>
        </div>
        <div className="mt-3 rounded-xl border border-white/10 bg-[#0d192b] p-5 text-sm text-slate-300">
          ROI за 12 месяцев: <strong className="text-cyan-200">{impact.annualRoiPercent === null ? "не рассчитывается при нулевых затратах" : `${fmt(impact.annualRoiPercent)}%`}</strong>.
          <span className="ml-2">Эффект первого месяца с разовыми затратами: <strong>{signedRub(impact.firstMonthNetRub)}</strong>.</span>
        </div>
      </section>
      <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5 md:p-6">
        <h2 className="text-xl font-bold">6. Чувствительность к реализуемой доле</h2>
        <p className="mt-2 text-sm text-slate-400">Если высвобожденное рабочее время нельзя монетизировать, оценочный финансовый эффект снижается. Это ключевое допущение.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[630px] text-left text-sm">
            <thead className="border-b border-white/15 text-xs text-slate-400"><tr><th className="p-3">Реализация</th><th className="p-3">Выгода/мес</th><th className="p-3">Нетто/мес</th><th className="p-3">Окупаемость</th></tr></thead>
            <tbody>{impact.sensitivity.map(r => <tr key={r.realizablePercent} className={`border-b border-white/10 ${r.realizablePercent === assumptions.realizablePercent ? "bg-cyan-400/5" : ""}`}>
              <td className="p-3">{r.realizablePercent}%</td><td className="p-3">{rub(r.estimatedGrossMonthlyRub)}</td>
              <td className="p-3">{signedRub(r.netMonthlyOperatingRub)}</td>
              <td className="p-3">{r.paybackMonths === null ? "Не достигается" : `${fmt(r.paybackMonths)} мес`}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>
      <section className="mt-5 rounded-2xl border border-cyan-400/20 bg-[#111b2d] p-5 md:p-6">
        <h2 className="text-xl font-bold">7. Экспорт учебного экономического обоснования</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">Отчёты указывают источник времени, допущения и ограничения. Они не подтверждают фактическую экономию, не меняют процессы и не сохраняют параметры расчёта в PostgreSQL.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={button} onClick={pdf} disabled={pdfBusy}>{pdfBusy ? "Создание PDF…" : "Скачать экономическое обоснование PDF"}</button>
          <button type="button" className={button} onClick={csv}>Скачать расчёт CSV</button>
        </div>
      </section>
    </>}
  </CloudShell>;
}
