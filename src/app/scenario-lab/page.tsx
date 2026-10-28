"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { CloudShell } from "@/components/cloud-shell";
import { calculateEconomicScenario, DEFAULT_ECONOMICS } from "@/lib/economic-analysis";
import { createClient } from "@/lib/supabase/client";
import { listCloudProcesses } from "@/lib/cloud-editor";
import { takeScenarioHandoff, type ScenarioHandoff } from "@/lib/diagnostic-handoff";
import { downloadScenarioPdf } from "@/lib/scenario-pdf";
import type { BusinessProcess, ProcessStep } from "@/types/process";

const DEMO: ProcessStep[] = [
  { id: "demo-receive", name: "Получение заявки", workMinutes: 5, waitMinutes: 2 },
  { id: "demo-review", name: "Проверка заявки", workMinutes: 10, waitMinutes: 26 },
];
const fmt = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);
const input = "mt-1.5 w-full min-w-0 rounded-lg border border-white/15 bg-[#080d18] px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400";
const button = "rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40";

function csvCell(value: string | number) {
  const raw = String(value);
  // Prevent spreadsheet formula injection when opening a report in Excel.
  const safe = /^[\s]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(lines: (string | number)[][]) {
  const csv = "\uFEFF" + lines.map((line) => line.map(csvCell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "friction-xray-scenario-lab-v1.5.csv";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Metric({ label, value, note, highlight }: { label: string; value: string; note: string; highlight?: boolean }) {
  return <div className="rounded-2xl border border-white/10 bg-[#111b2d] p-4">
    <p className="text-xs text-slate-400">{label}</p>
    <p className={`mt-3 text-2xl font-bold ${highlight ? "text-emerald-300" : "text-white"}`}>{value}</p>
    <p className="mt-1 text-xs leading-5 text-slate-500">{note}</p>
  </div>;
}

export default function ScenarioLabPage() {
  const [processName, setProcessName] = useState("Обработка студенческой заявки — демонстрация");
  const [source, setSource] = useState<"demo" | "cloud">("demo");
  const [steps, setSteps] = useState<ProcessStep[]>(DEMO.map((x) => ({ ...x })));
  const [stageId, setStageId] = useState(DEMO[1].id);
  const [waitReduction, setWaitReduction] = useState(50);
  const [workReduction, setWorkReduction] = useState(0);
  const [monthlyCases, setMonthlyCases] = useState(100);
  const [hourlyRate, setHourlyRate] = useState(500);
  const [realizablePercent, setRealizablePercent] = useState(0);
  const [operatingCost, setOperatingCost] = useState(0);
  const [oneTimeCost, setOneTimeCost] = useState(0);
  const [cloud, setCloud] = useState<BusinessProcess[]>([]);
  const [cloudId, setCloudId] = useState("");
  const [loading, setLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [notice, setNotice] = useState("Никакие изменения в PostgreSQL не записываются.");
  const [nextStageNo, setNextStageNo] = useState(3);
  const handoffRef = useRef<ScenarioHandoff | null | undefined>(undefined);

  const chosenId = steps.some((s) => s.id === stageId) ? stageId : (steps[0]?.id ?? "");
  const inputs = useMemo(() => ({
    ...DEFAULT_ECONOMICS,
    stageId: chosenId,
    monthlyCases,
    hourlyRateRub: hourlyRate,
    waitReductionPercent: waitReduction,
    workReductionPercent: workReduction,
    realizablePercent,
    monthlyOperatingCostRub: operatingCost,
    oneTimeCostRub: oneTimeCost,
  }), [chosenId, monthlyCases, hourlyRate, waitReduction, workReduction, realizablePercent, operatingCost, oneTimeCost]);
  const result = useMemo(() => calculateEconomicScenario(steps, inputs), [steps, inputs]);
  const variations = useMemo(() => [0, 25, 50, 75, 100].map((percent) => ({
    percent,
    data: calculateEconomicScenario(steps, { ...inputs, waitReductionPercent: percent }),
  })), [steps, inputs]);
  const maxStage = Math.max(1, ...steps.map((s) => s.workMinutes + s.waitMinutes));

  useEffect(() => {
    // Preserve payload across React StrictMode's development effect replay.
    if (handoffRef.current === undefined) handoffRef.current = takeScenarioHandoff();
    const transfer = handoffRef.current;
    if (!transfer) return;
    let active = true;
    if (transfer.source === "demo") {
      setSteps(transfer.stages.map((s) => ({ ...s })));
      setProcessName(transfer.processName);
      setSource("demo");
      setStageId(transfer.stageId);
      setWaitReduction(transfer.reductionPercent);
      setWorkReduction(0);
      setRealizablePercent(0);
      setOperatingCost(0);
      setOneTimeCost(0);
      setNextStageNo(transfer.stages.length + 1);
      setNotice("Этап передан из диагностики. Синтетические данные, без записи в PostgreSQL.");
    } else {
      const cloudTransfer = transfer;
      const loadAuthorizedCopy = async () => {
        setLoading(true);
        setNotice("Проверяем доступ и заново читаем процесс через Supabase RLS...");
        try {
          const client = createClient();
          const { data: { user }, error } = await client.auth.getUser();
          if (error) throw error;
          if (!user) throw new Error("Необходимо войти в Supabase для повторного чтения процесса.");
          const processes = await listCloudProcesses(client);
          if (!active) return;
          const selected = processes.find((p) => p.id === cloudTransfer.processId);
          if (!selected?.steps?.length) throw new Error("Процесс больше не доступен этому пользователю или не содержит этапов.");
          if (!selected.steps.some((s) => s.id === cloudTransfer.stageId)) {
            throw new Error("Выбранный этап изменился или был удалён. Вернитесь в диагностику.");
          }
          setCloud(processes);
          setCloudId(selected.id);
          setSteps(selected.steps.map((s) => ({ ...s })));
          setProcessName(selected.name);
          setSource("cloud");
          setStageId(cloudTransfer.stageId);
          setWaitReduction(cloudTransfer.reductionPercent);
          setWorkReduction(0);
          setRealizablePercent(0);
          setOperatingCost(0);
          setOneTimeCost(0);
          setNextStageNo(selected.steps.length + 1);
          setNotice("Связанный сценарий загружен из PostgreSQL с повторной проверкой прав. Это только локальная копия; CSV-журнал не используется.");
        } catch (error) {
          if (active) setNotice(error instanceof Error ? "Передача отклонена: " + error.message : "Не удалось загрузить сценарий.");
        } finally {
          if (active) setLoading(false);
        }
      };
      void loadAuthorizedCopy();
    }
    return () => { active = false; };
  }, []);

  function resetDemo() {
    setSource("demo"); setProcessName("Обработка студенческой заявки — демонстрация");
    setSteps(DEMO.map((s) => ({ ...s }))); setStageId(DEMO[1].id);
    setWaitReduction(50); setWorkReduction(0); setMonthlyCases(100); setHourlyRate(500);
    setRealizablePercent(0); setOperatingCost(0); setOneTimeCost(0); setNextStageNo(3);
    setNotice("Загружены синтетические демонстрационные значения: 43 → 30 мин при сокращении ожидания на 50%.");
  }

  async function fetchCloud() {
    setLoading(true); setNotice("Читаем список ваших процессов из PostgreSQL...");
    try {
      const client = createClient();
      const { data: { user }, error } = await client.auth.getUser();
      if (error) throw error;
      if (!user) { setNotice("Войдите в аккаунт Supabase, чтобы выбрать облачный процесс. Демо работает без входа."); return; }
      const processes = await listCloudProcesses(client);
      setCloud(processes);
      setCloudId(processes[0]?.id ?? "");
      setNotice(processes.length ? `Доступных процессов: ${processes.length}. Выберите один и нажмите «Копировать в лабораторию».` : "У вашего аккаунта пока нет доступных процессов.");
    } catch (e) {
      setNotice(e instanceof Error ? `Ошибка чтения PostgreSQL: ${e.message}` : "Ошибка чтения PostgreSQL.");
    } finally { setLoading(false); }
  }

  function copyCloud() {
    const process = cloud.find((p) => p.id === cloudId);
    if (!process?.steps?.length) { setNotice("Не удалось выбрать процесс с этапами."); return; }
    setSource("cloud"); setProcessName(process.name); setSteps(process.steps.map((s) => ({ ...s })));
    setStageId(process.steps[0].id); setNotice("Копия этапов загружена в локальную лабораторию. Supabase не будет изменён.");
  }

  function changeStep(id: string, key: "name" | "workMinutes" | "waitMinutes", value: string) {
    setSteps((old) => old.map((s) => s.id !== id ? s : { ...s, [key]: key === "name" ? value : (value === "" ? 0 : Number(value)) }));
  }

  function addStep() {
    if (steps.length >= 8) return;
    const id = `scenario-step-${nextStageNo}`;
    setSteps((old) => [...old, { id, name: `Этап ${nextStageNo}`, workMinutes: 5, waitMinutes: 0 }]);
    setNextStageNo((n) => n + 1);
  }

  function removeStep(id: string) {
    if (steps.length <= 1) return;
    setSteps((old) => old.filter((s) => s.id !== id));
    if (stageId === id) setStageId(steps.find((s) => s.id !== id)?.id ?? "");
  }

  async function exportPdf() {
    if (!result || pdfLoading) return;
    setPdfLoading(true);
    setNotice("Формируем PDF-файл...");
    try {
      await downloadScenarioPdf({
        processName,
        source,
        targetStage: steps.find((s) => s.id === chosenId)?.name ?? "",
        waitReductionPercent: waitReduction,
        workReductionPercent: workReduction,
        monthlyCases,
        baselineMinutes: result.baselineCycleMinutes,
        optimizedMinutes: result.optimizedCycleMinutes,
        reductionPercent: result.reductionPercent,
        monthlyWaitingHoursAvoided: result.monthlyWaitingHoursAvoided,
        estimatedNetMonthlyBenefitRub: result.estimatedNetMonthlyBenefitRub,
        stages: steps.map((s) => ({ name: s.name, workMinutes: s.workMinutes, waitMinutes: s.waitMinutes })),
        comparisons: variations.filter((v) => v.data !== null).map((v) => ({
          waitReductionPercent: v.percent,
          cycleMinutes: v.data!.optimizedCycleMinutes,
          reductionPercent: v.data!.reductionPercent,
        })),
      });
      setNotice("PDF подготовлен. Проверьте папку загрузок браузера.");
    } catch (e) {
      setNotice(e instanceof Error ? "Ошибка создания PDF: " + e.message : "Ошибка создания PDF. Проверьте браузер.");
    } finally {
      setPdfLoading(false);
    }
  }

  function exportReport() {
    if (!result) return;
    const lines: (string | number)[][] = [
      ["Friction X-Ray", "Scenario Lab v1.5"],
      ["Процесс", processName], ["Режим", source === "demo" ? "СИНТЕТИЧЕСКИЕ ДАННЫЕ" : "Локальная копия из PostgreSQL"],
      ["Примечание", "Модель последовательного процесса; результаты сценарные, не измеренный эффект"],
      ["Этап оптимизации", steps.find((s) => s.id === chosenId)?.name ?? ""],
      ["До, мин", result.baselineCycleMinutes], ["После, мин", result.optimizedCycleMinutes],
      ["Сокращение, %", result.reductionPercent],
      ["Заявок в месяц, прогноз", monthlyCases], ["Снижение ожидания, %", waitReduction],
      ["Снижение работы, %", workReduction], ["Освобожденные часы ожидания в месяц", result.monthlyWaitingHoursAvoided],
      ["Освобожденные часы труда в месяц", result.monthlyWorkingHoursFreed],
      ["Оценка чистого эффекта в месяц, ₽", result.estimatedNetMonthlyBenefitRub],
      [], ["Вариант сокращения ожидания, %", "Цикл после, мин", "Снижение, %"],
      ...variations.filter((row) => row.data).map((row) => [row.percent, row.data!.optimizedCycleMinutes, row.data!.reductionPercent]),
      [], ["Этап", "Работа, мин", "Ожидание, мин"],
      ...steps.map((s) => [s.name, s.workMinutes, s.waitMinutes] as (string | number)[]),
    ];
    downloadCsv(lines);
  }

  function numeric(key: "monthlyCases" | "hourlyRate" | "realizablePercent" | "operatingCost" | "oneTimeCost", e: ChangeEvent<HTMLInputElement>) {
    const n = Number(e.target.value);
    const v = Number.isFinite(n) ? n : 0;
    if (key === "monthlyCases") setMonthlyCases(v);
    if (key === "hourlyRate") setHourlyRate(v);
    if (key === "realizablePercent") setRealizablePercent(v);
    if (key === "operatingCost") setOperatingCost(v);
    if (key === "oneTimeCost") setOneTimeCost(v);
  }

  return <CloudShell title="Лаборатория сценариев" eyebrow="FRICTION X-RAY · V1.5 · WHAT-IF LAB" active="scenario-lab" description="Сравнение вариантов оптимизации без изменения исходных данных в PostgreSQL." actions={<button type="button" className={button} onClick={resetDemo}>Сбросить демо</button>}>
    <div className="mt-5 rounded-xl border border-amber-400/30 bg-amber-400/5 p-4 text-sm leading-6 text-amber-200">
      <strong>Важно:</strong> модель предполагает последовательные этапы. По умолчанию используются синтетические данные. Сокращение ожидания не является автоматической денежной экономией. Все изменения — только в памяти текущей страницы, без записи в базу.
    </div>
    <p role="status" className="mt-3 text-sm text-cyan-200" aria-live="polite">{notice}</p>

    <section className="mt-6 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
      <h2 className="text-xl font-bold">1. Выберите исходный процесс</h2>
      <div className="mt-4 flex flex-wrap gap-2 print:hidden">
        <button type="button" className={button} onClick={resetDemo}>Демонстрационные данные (43 мин)</button>
        <button type="button" className={button} onClick={() => void fetchCloud()} disabled={loading}>{loading ? "Загрузка..." : "Прочитать мои процессы из PostgreSQL"}</button>
      </div>
      {cloud.length > 0 && <div className="mt-4 flex flex-wrap items-end gap-2 print:hidden">
        <label className="min-w-[220px] flex-1 text-xs text-slate-400">Доступный процесс
          <select className={input} value={cloudId} onChange={(e) => setCloudId(e.target.value)}>{cloud.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>
        <button type="button" className={button} onClick={copyCloud}>Копировать в лабораторию</button>
      </div>}
      <label className="mt-4 block text-xs text-slate-400">Название процесса
        <input className={input} value={processName} maxLength={160} onChange={(e) => setProcessName(e.target.value)} />
      </label>
      <p className="mt-2 text-xs text-slate-500">Источник: {source === "demo" ? "синтетический пример" : "локальная копия оценок этапов из PostgreSQL (не CSV)"}.</p>
    </section>

    <div className="mt-5 grid gap-5 xl:grid-cols-2">
      <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold">2. Этапы и исходные времена</h2>
          <button type="button" className={button} onClick={addStep} disabled={steps.length >= 8}>+ Этап</button>
        </div>
        <div className="mt-4 space-y-4">
          {steps.map((s, i) => <div key={s.id} className="rounded-xl border border-white/10 bg-[#080d18] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-cyan-300">ЭТАП {i + 1}</span>
              <button type="button" disabled={steps.length <= 1} className="text-xs text-rose-300 disabled:opacity-30" onClick={() => removeStep(s.id)}>Удалить</button>
            </div>
            <label className="mt-2 block text-xs text-slate-400">Название этапа
              <input className={input} value={s.name} maxLength={90} onChange={(e) => changeStep(s.id, "name", e.target.value)} />
            </label>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="text-xs text-slate-400">Работа, мин
                <input type="number" min={0} max={100000} step={0.5} className={input} value={s.workMinutes} onChange={(e) => changeStep(s.id, "workMinutes", e.target.value)}/>
              </label>
              <label className="text-xs text-slate-400">Ожидание, мин
                <input type="number" min={0} max={100000} step={0.5} className={input} value={s.waitMinutes} onChange={(e) => changeStep(s.id, "waitMinutes", e.target.value)}/>
              </label>
            </div>
            <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-slate-700" role="img" aria-label={`Этап ${s.name}: работа ${s.workMinutes}, ожидание ${s.waitMinutes} минут`}>
              <div className="bg-cyan-400" style={{ width: `${Math.max(0, s.workMinutes) / maxStage * 100}%` }}/>
              <div className="bg-amber-400" style={{ width: `${Math.max(0, s.waitMinutes) / maxStage * 100}%` }}/>
            </div>
          </div>)}
        </div>
        <p className="mt-4 text-xs text-slate-400"><span className="text-cyan-300">●</span> Работа &nbsp; <span className="text-amber-300">●</span> Ожидание</p>
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <h2 className="text-xl font-bold">3. Условия сценария</h2>
        <label className="mt-4 block text-xs text-slate-400">Оптимизируемый этап
          <select className={input} value={chosenId} onChange={(e) => setStageId(e.target.value)}>{steps.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        </label>
        <label className="mt-5 block text-xs text-slate-400">Сокращение ожидания: <strong className="text-cyan-300">{waitReduction}%</strong>
          <input type="range" min={0} max={100} step={5} value={waitReduction} onChange={(e) => setWaitReduction(Number(e.target.value))} className="mt-3 w-full accent-cyan-400"/>
        </label>
        <label className="mt-5 block text-xs text-slate-400">Сокращение работы: <strong className="text-cyan-300">{workReduction}%</strong>
          <input type="range" min={0} max={100} step={5} value={workReduction} onChange={(e) => setWorkReduction(Number(e.target.value))} className="mt-3 w-full accent-cyan-400"/>
        </label>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <label className="text-xs text-slate-400">Заявок в месяц (прогноз)
            <input type="number" min={0} max={1000000} step={1} className={input} value={monthlyCases} onChange={(e) => numeric("monthlyCases", e)}/>
          </label>
          <label className="text-xs text-slate-400">Стоимость часа, ₽
            <input type="number" min={0} max={100000000} className={input} value={hourlyRate} onChange={(e) => numeric("hourlyRate", e)}/>
          </label>
          <label className="text-xs text-slate-400">Реализуемая доля, %
            <input type="number" min={0} max={100} className={input} value={realizablePercent} onChange={(e) => numeric("realizablePercent", e)}/>
          </label>
          <label className="text-xs text-slate-400">Расходы в месяц, ₽
            <input type="number" min={0} max={1000000000} className={input} value={operatingCost} onChange={(e) => numeric("operatingCost", e)}/>
          </label>
          <label className="text-xs text-slate-400">Разовые расходы, ₽
            <input type="number" min={0} max={1000000000} className={input} value={oneTimeCost} onChange={(e) => numeric("oneTimeCost", e)}/>
          </label>
        </div>
        <p className="mt-4 rounded-xl border border-white/10 bg-[#080d18] p-3 text-xs leading-5 text-slate-400">Денежная экономия учитывает только сокращение времени работы и отдельно заданную реализуемую долю. Сокращение ожидания отражается во времени процесса, а не напрямую в зарплатных расходах.</p>
      </section>
    </div>

    {!result ? <div role="alert" className="mt-5 rounded-xl border border-rose-400/30 bg-rose-400/10 p-5 text-sm text-rose-200">Некорректные исходные данные. Проверьте отрицательные числа, проценты и количество заявок.</div> : <>
      <section className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Результаты сценария">
        <Metric label="Цикл до" value={`${fmt(result.baselineCycleMinutes)} мин`} note="Работа + ожидание"/>
        <Metric label="Цикл после" value={`${fmt(result.optimizedCycleMinutes)} мин`} note="Расчётный сценарий, не факт" highlight/>
        <Metric label="Сокращение цикла" value={`${fmt(result.reductionPercent)}%`} note={`${fmt(result.savedCycleMinutesPerCase)} мин на заявку`} highlight/>
        <Metric label="Ожидание в месяц" value={`${fmt(result.monthlyWaitingHoursAvoided)} ч`} note="Высвобожденные часы ожидания"/>
      </section>
      <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <h2 className="text-xl font-bold">4. Сравнение пяти сценариев</h2>
        <p className="mt-2 text-sm text-slate-400">Каждая строка моделирует сокращение ожидания выбранного этапа. Сокращение работы и прочие предположения остаются одинаковыми.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[550px] text-left text-sm">
            <thead className="border-b border-white/15 text-xs text-slate-400"><tr><th className="px-3 py-3">Ожидание ↓</th><th className="px-3 py-3">Цикл после</th><th className="px-3 py-3">Эффект</th><th className="px-3 py-3">Сравнение</th></tr></thead>
            <tbody>{variations.map(({ percent, data }) => <tr key={percent} className="border-b border-white/10">
              <td className="px-3 py-3 font-semibold">{percent}%</td>
              <td className="px-3 py-3">{data ? `${fmt(data.optimizedCycleMinutes)} мин` : "—"}</td>
              <td className="px-3 py-3 text-emerald-300">{data ? `${fmt(data.reductionPercent)}%` : "—"}</td>
              <td className="px-3 py-3"><div className="h-2 w-full overflow-hidden rounded-full bg-slate-700"><div className="h-full bg-cyan-400" style={{ width: `${data && result.baselineCycleMinutes ? Math.max(0, Math.min(100, data.optimizedCycleMinutes / result.baselineCycleMinutes * 100)) : 0}%` }}/></div></td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="mt-5 rounded-xl border border-white/10 bg-[#080d18] p-4 text-sm">
          <span className="text-slate-400">Расчётный чистый эффект / месяц: </span>
          <strong className="text-white">{fmt(result.estimatedNetMonthlyBenefitRub)} ₽</strong>
          <p className="mt-2 text-xs text-slate-500">Модель не гарантирует реальную экономию. Отрицательное значение возможно, если вы указали эксплуатационные расходы.</p>
        </div>
        <div className="mt-5 flex flex-wrap gap-2 print:hidden">
          <button type="button" className={`${button} border-cyan-400/40 text-cyan-200`} onClick={exportReport}>Скачать сравнительный CSV</button>
          <button type="button" className={button} onClick={() => void exportPdf()} disabled={pdfLoading}>{pdfLoading ? "Формирование PDF..." : "Скачать PDF (файл)"}</button>
          <button type="button" className={button} onClick={() => window.print()}>Печать через браузер</button>
        </div>
      </section>
    </>}
  </CloudShell>;
}
