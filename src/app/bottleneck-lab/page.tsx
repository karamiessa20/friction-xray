"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CloudShell } from "@/components/cloud-shell";
import { createClient } from "@/lib/supabase/client";
import { listCloudProcesses } from "@/lib/cloud-editor";
import { saveScenarioHandoff } from "@/lib/diagnostic-handoff";
import { analyzeBottlenecks, type StageDiagnosis } from "@/lib/bottleneck-analysis";
import type { BusinessProcess, ProcessStep } from "@/types/process";

const DEMO: ProcessStep[] = [
  { id: "fx-demo-1", name: "Получение заявки", workMinutes: 5, waitMinutes: 2 },
  { id: "fx-demo-2", name: "Проверка заявки", workMinutes: 10, waitMinutes: 26 },
  { id: "fx-demo-3", name: "Согласование", workMinutes: 8, waitMinutes: 5 },
  { id: "fx-demo-4", name: "Выдача ответа", workMinutes: 5, waitMinutes: 4 },
];
const button = "rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40";
const input = "mt-1.5 w-full min-w-0 rounded-lg border border-white/15 bg-[#080d18] px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400";
const fmt = (v: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(v);

function escapedCell(value: string | number) {
  const raw = String(value);
  // Prevent formula injection when a downloaded CSV is opened in Excel.
  const safe = /^[\s]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function csvDownload(lines: (string | number)[][]) {
  const data = "\uFEFF" + lines.map((line) => line.map(escapedCell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([data], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "friction-xray-bottlenecks-v1.7.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function InfoTile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return <div className="rounded-2xl border border-white/10 bg-[#111b2d] p-4">
    <p className="text-xs text-slate-400">{label}</p>
    <p className="mt-3 text-2xl font-bold text-cyan-200">{value}</p>
    <p className="mt-1 text-xs leading-5 text-slate-500">{hint}</p>
  </div>;
}

function WaitBar({ row, maxWait }: { row: StageDiagnosis; maxWait: number }) {
  return <div className="h-2 w-full overflow-hidden rounded-full bg-slate-700" role="img" aria-label={`${row.name}: ожидание ${fmt(row.waitMinutes)} мин`}>
    <div className="h-full bg-amber-400" style={{ width: `${maxWait ? row.waitMinutes / maxWait * 100 : 0}%` }} />
  </div>;
}

export default function BottleneckLabPage() {
  const [steps, setSteps] = useState<ProcessStep[]>(DEMO.map((s) => ({ ...s })));
  const [processName, setProcessName] = useState("Обработка студенческой заявки — демонстрация");
  const [source, setSource] = useState<"demo" | "cloud">("demo");
  const [reductionPercent, setReductionPercent] = useState(50);
  const [cloud, setCloud] = useState<BusinessProcess[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [analyzedCloudId, setAnalyzedCloudId] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("Загружены синтетические демонстрационные данные. PostgreSQL не изменяется.");
  const [showAll, setShowAll] = useState(false);

  const diagnosis = useMemo(() => analyzeBottlenecks(steps, reductionPercent), [steps, reductionPercent]);
  const maxWait = Math.max(0, ...steps.map((s) => s.waitMinutes));
  const displayedRows = diagnosis?.ranked.slice(0, showAll ? diagnosis.ranked.length : 5) ?? [];

  function resetDemo() {
    setSteps(DEMO.map((s) => ({ ...s })));
    setProcessName("Обработка студенческой заявки — демонстрация");
    setSource("demo");
    setAnalyzedCloudId("");
    setReductionPercent(50);
    setShowAll(false);
    setNotice("Демо восстановлено. 65 мин в целом; 37 мин ожидания; основной узкий участок — «Проверка заявки» (26 мин ожидания).");
  }

  async function fetchProcesses() {
    setLoading(true);
    setNotice("Читаем доступные процессы из PostgreSQL...");
    try {
      const client = createClient();
      const { data: { user }, error } = await client.auth.getUser();
      if (error) throw error;
      if (!user) {
        setNotice("Для чтения PostgreSQL войдите в Supabase. Синтетическое демо доступно без входа.");
        return;
      }
      const rows = await listCloudProcesses(client);
      setCloud(rows);
      setSelectedId(rows[0]?.id ?? "");
      setNotice(rows.length ? `Доступных процессов: ${rows.length}. Выберите процесс и нажмите «Анализировать копию».` : "Для этого аккаунта нет доступных процессов.");
    } catch (e) {
      setNotice(e instanceof Error ? `Ошибка PostgreSQL: ${e.message}` : "Не удалось прочитать процессы.");
    } finally {
      setLoading(false);
    }
  }

  function selectCloud() {
    const selected = cloud.find((p) => p.id === selectedId);
    if (!selected || !selected.steps?.length) {
      setNotice("У выбранного процесса нет этапов.");
      return;
    }
    // Copy, never mutate the data returned by Supabase.
    setSteps(selected.steps.map((s) => ({ ...s })));
    setProcessName(selected.name);
    setSource("cloud");
    setAnalyzedCloudId(selected.id);
    setShowAll(false);
    setNotice("Загружена локальная копия оценок этапов. Данные PostgreSQL не изменены. Журнал событий CSV не используется.");
  }

  function openInScenarioLab(stage: StageDiagnosis) {
    if (stage.waitMinutes <= 0) {
      setNotice("Для выбранного этапа ожидание равно нулю. Выберите этап с задержкой.");
      return;
    }
    try {
      if (source === "cloud") {
        if (!analyzedCloudId) throw new Error("Не найден ID проанализированного процесса. Загрузите копию ещё раз.");
        saveScenarioHandoff({ source: "cloud", processId: analyzedCloudId, stageId: stage.id, reductionPercent });
      } else {
        saveScenarioHandoff({ source: "demo", processName, stages: steps.map((s) => ({ ...s })), stageId: stage.id, reductionPercent });
      }
      // Full, same-tab navigation guarantees a fresh receiver mount after a prior scenario visit.
      // The handoff token is only a flag; no process data or credentials appear in the URL.
      window.location.assign("/scenario-lab?fx_handoff=1");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось открыть лабораторию сценариев.");
    }
  }

  function download() {
    if (!diagnosis) return;
    const lines: (string | number)[][] = [
      ["Friction X-Ray", "Bottleneck Lab v1.7"],
      ["Процесс", processName],
      ["Источник", source === "demo" ? "СИНТЕТИЧЕСКОЕ ДЕМО" : "ЛОКАЛЬНАЯ КОПИЯ ЭТАПОВ ИЗ POSTGRESQL"],
      ["Метод", "Ранжирование по времени ожидания; последовательная модель; оценки, не фактическое измерение"],
      ["Сумма работы, мин", diagnosis.totalWorkMinutes],
      ["Сумма ожидания, мин", diagnosis.totalWaitMinutes],
      ["Цикл, мин", diagnosis.baselineCycleMinutes],
      ["Доля ожидания в цикле, %", diagnosis.waitingPercentOfCycle],
      ["Сценарий сокращения ожидания этапа, %", diagnosis.reductionPercent],
      [],
      ["Место", "Этап", "Работа, мин", "Ожидание, мин", "Доля общего ожидания, %", "Доля цикла, %", "Экономия при сценарии, мин", "Цикл после, мин", "Улучшение цикла, %", "Гипотеза для проверки"],
      ...diagnosis.ranked.map((s, i) => [i + 1, s.name, s.workMinutes, s.waitMinutes, s.waitingSharePercent, s.cycleSharePercent, s.hypotheticalMinutesSaved, s.hypotheticalCycleMinutes, s.hypotheticalImprovementPercent, s.recommendation]),
    ];
    csvDownload(lines);
    setNotice("Отчёт CSV сформирован локально. Изменения в базе данных отсутствуют.");
  }

  return <CloudShell title="Диагностика узких мест" eyebrow="FRICTION X-RAY · V1.7 · BOTTLENECK DIAGNOSTICS" active="bottleneck-lab" description="Ранжирование задержек и проверяемые гипотезы оптимизации — без записи в базу." actions={<button type="button" onClick={resetDemo} className={button}>Сбросить демо</button>}>
    <p className="mt-5 rounded-xl border border-amber-400/30 bg-amber-400/5 p-4 text-sm leading-6 text-amber-200">
      <strong>Методика:</strong> этапы считаются последовательными. Приоритет определяется длительностью ожидания, а не установленной причиной задержки. «Рекомендации» — прозрачные правила, не генеративный ИИ и не доказательство экономического эффекта. Данные PostgreSQL читаются только по правам пользователя.
    </p>
    <p role="status" aria-live="polite" className="mt-3 text-sm text-cyan-200">{notice}</p>

    <section className="mt-6 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
      <h2 className="text-xl font-bold">1. Источник данных</h2>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={button} onClick={resetDemo}>Демо (4 этапа)</button>
        <button type="button" className={button} onClick={() => void fetchProcesses()} disabled={loading}>{loading ? "Загрузка..." : "Прочитать мои процессы из PostgreSQL"}</button>
      </div>
      {cloud.length > 0 && <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="min-w-[220px] flex-1 text-xs text-slate-400">Доступный процесс
          <select className={input} value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
            {cloud.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <button type="button" className={button} onClick={selectCloud}>Анализировать копию</button>
      </div>}
      <div className="mt-4 text-xs leading-6 text-slate-400">
        <p>Процесс: <span className="text-white">{processName}</span></p>
        <p>Источник: {source === "demo" ? "синтетические данные" : "копия оценочных этапов PostgreSQL (не CSV)"}</p>
        <p>Количество этапов: {steps.length}</p>
      </div>
    </section>

    {!diagnosis ? <section role="alert" className="mt-5 rounded-xl border border-rose-400/30 bg-rose-400/10 p-5 text-rose-200">Некорректные данные или слишком много этапов (максимум 150). Проверьте длительности.</section> : <>
      <section className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Основные показатели">
        <InfoTile label="Полный цикл" value={`${fmt(diagnosis.baselineCycleMinutes)} мин`} hint="Работа + ожидание" />
        <InfoTile label="Всего ожидания" value={`${fmt(diagnosis.totalWaitMinutes)} мин`} hint="Сумма всех задержек" />
        <InfoTile label="Доля ожидания" value={`${fmt(diagnosis.waitingPercentOfCycle)}%`} hint="От общей продолжительности" />
        <InfoTile label="Главный кандидат" value={diagnosis.topBottleneck ? `${fmt(diagnosis.topBottleneck.waitMinutes)} мин` : "Нет ожидания"} hint={diagnosis.topBottleneck?.name ?? "Задержки не указаны"} />
      </section>

      <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <h2 className="text-xl font-bold">2. Проверяемый сценарий</h2>
        <p className="mt-2 text-sm leading-6 text-slate-400">Для каждой строки отдельно рассчитывается сокращение ожидания <strong>только этого этапа</strong>. Результаты нельзя суммировать без отдельной модели.</p>
        <label className="mt-5 block text-sm text-slate-200">Гипотеза: сократить ожидание одного этапа на <strong className="text-cyan-300">{reductionPercent}%</strong>
          <input type="range" min={0} max={100} step={5} value={reductionPercent} onChange={(e) => setReductionPercent(Number(e.target.value))} className="mt-3 w-full accent-cyan-400" />
        </label>
        {diagnosis.topBottleneck && <div className="mt-4 rounded-xl border border-cyan-400/20 bg-[#080d18] p-4 text-sm leading-7">
          <p>Первый кандидат: <strong>{diagnosis.topBottleneck.name}</strong></p>
          <p>Сейчас: <strong>{fmt(diagnosis.baselineCycleMinutes)} мин</strong> → сценарий: <strong className="text-emerald-300">{fmt(diagnosis.topBottleneck.hypotheticalCycleMinutes)} мин</strong></p>
          <p className="text-xs text-slate-400">Время, которое гипотетически можно убрать: {fmt(diagnosis.topBottleneck.hypotheticalMinutesSaved)} мин; улучшение полного цикла: {fmt(diagnosis.topBottleneck.hypotheticalImprovementPercent)}%.</p>
        </div>}
        {diagnosis.topBottleneck && <button type="button" className="mt-4 rounded-xl border border-cyan-400/40 px-4 py-2.5 text-sm font-semibold text-cyan-200 hover:bg-cyan-400/10"
          onClick={() => openInScenarioLab(diagnosis.topBottleneck!)}>
          Проверить главный узкий этап в лаборатории сценариев →
        </button>}
      </section>

      <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-xl font-bold">3. Рейтинг этапов по ожиданию</h2>
            <p className="mt-1 text-xs text-slate-400">Строгое ранжирование по убыванию минут ожидания. Совпадения сохраняют исходный порядок.</p>
          </div>
          <button className={`${button} border-cyan-400/40 text-cyan-200`} type="button" onClick={download}>Скачать диагностику CSV</button>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-[830px] w-full text-left text-sm">
            <thead className="border-b border-white/15 text-xs text-slate-400"><tr>
              <th className="px-2 py-3">№</th><th className="px-2 py-3">Этап</th><th className="px-2 py-3">Работа</th><th className="px-2 py-3">Ожидание</th><th className="px-2 py-3">Доля ожидания</th><th className="px-2 py-3">Цикл после</th><th className="px-2 py-3">Влияние</th><th className="px-2 py-3">Действие</th>
            </tr></thead>
            <tbody>{displayedRows.map((s, i) => <tr key={`${s.id}-${s.position}`} className="border-b border-white/10 align-top">
              <td className="px-2 py-3 font-semibold text-cyan-300">{i + 1}</td>
              <td className="px-2 py-3"><span className="font-semibold">{s.name}</span><p className="mt-1 text-xs text-slate-500">Этап #{s.position}</p></td>
              <td className="px-2 py-3">{fmt(s.workMinutes)} мин</td>
              <td className="min-w-[110px] px-2 py-3"><strong>{fmt(s.waitMinutes)} мин</strong><div className="mt-2"><WaitBar row={s} maxWait={maxWait}/></div></td>
              <td className="px-2 py-3">{fmt(s.waitingSharePercent)}%</td>
              <td className="px-2 py-3 text-emerald-300">{fmt(s.hypotheticalCycleMinutes)} мин</td>
              <td className="px-2 py-3">{fmt(s.hypotheticalImprovementPercent)}%</td><td className="px-2 py-3"><button type="button" className="rounded-lg border border-cyan-400/40 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/10 disabled:opacity-30" disabled={s.waitMinutes <= 0} onClick={() => openInScenarioLab(s)}>Смоделировать →</button></td>
            </tr>)}</tbody>
          </table>
        </div>
        {diagnosis.ranked.length > 5 && <button type="button" className={`${button} mt-3`} onClick={() => setShowAll((x) => !x)}>{showAll ? "Показать топ-5" : `Показать все этапы (${diagnosis.ranked.length})`}</button>}
        <p className="mt-4 text-xs text-slate-400">«Доля ожидания» = минуты ожидания этапа ÷ сумма ожидания всех этапов. «Влияние» = экономия времени сценария ÷ полный цикл. Не является денежным эффектом.</p>
      </section>

      <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <h2 className="text-xl font-bold">4. Приоритетные гипотезы для проверки</h2>
        <p className="mt-2 text-sm text-slate-400">Это объяснимые правила на основании длительности, а не доказанные причины задержки.</p>
        {diagnosis.ranked.slice(0, 3).map((s, i) => <div key={`${s.id}-${s.position}`} className="mt-4 rounded-xl border border-white/10 bg-[#080d18] p-4">
          <p className="text-sm font-semibold text-cyan-200">{i + 1}. {s.name}</p>
          <p className="mt-1 text-sm text-slate-200">{s.recommendation}</p>
          <p className="mt-2 text-xs text-slate-500">Основание: ожидание {fmt(s.waitMinutes)} мин ({fmt(s.waitingSharePercent)}% всех ожиданий), работа {fmt(s.workMinutes)} мин.</p>
        </div>)}
        <p className="mt-5 text-xs leading-6 text-slate-500">Следующий шаг: в <Link className="text-cyan-300 underline" href="/scenario-lab">Лаборатории сценариев</Link> можно выбрать этот же процесс и отдельно проверить вариант оптимизации с PDF-отчётом.</p>
      </section>
    </>}
  </CloudShell>;
}
