"use client";

import Link from "next/link";
import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from "react";
import { calculateProcessMetrics } from "@/lib/process-metrics";
import { stepSignature, summarizeEvents, type EventDataset } from "@/lib/event-analysis";
import { EVENT_STORAGE_KEY, readEventDatasets } from "@/lib/event-storage";
import {
  PROCESS_STORAGE_KEY,
  readProcessStorage,
  saveSelectedProcessId,
  type StoredProcessState,
  type StorageReadResult,
} from "@/lib/process-storage";

const format = (value: number) =>
  Number(value.toFixed(1)).toLocaleString("ru-RU");

type ScreenStatus = "loading" | StorageReadResult["status"];

export default function Home() {
  const [state, setState] = useState<StoredProcessState | null>(null);
  const [status, setStatus] = useState<ScreenStatus>("loading");
  const [reduction, setReduction] = useState(50);
  const [selectionError, setSelectionError] = useState(false);
  const [datasets, setDatasets] = useState<Record<string, EventDataset>>({});

  const reload = useCallback(() => {
    const read = readProcessStorage();
    setStatus(read.status);
    setState(read.status === "ok" ? read.data : null);
    const imported = readEventDatasets();
    setDatasets(imported.status === "ok" ? imported.datasets : {});
  }, []);

  useEffect(() => {
    reload();
    const onStorage = (event: StorageEvent) => {
      if (event.key === PROCESS_STORAGE_KEY || event.key === EVENT_STORAGE_KEY || event.key === null) reload();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") reload();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reload]);

  const process =
    state?.processes.find((item) => item.id === state.selectedId) ??
    state?.processes[0] ??
    null;

  const dataset = process ? datasets[process.id] : undefined;
  const dataStale = Boolean(dataset && process && dataset.stepSignature !== stepSignature(process.steps));
  const importedStats = useMemo(() => {
    if (!process || !dataset || dataStale) return null;
    return summarizeEvents(process.steps, dataset.entries);
  }, [process, dataset, dataStale]);
  const displaySteps = useMemo(
    () => importedStats?.stageAverages ?? process?.steps ?? [],
    [importedStats, process],
  );
  const metrics = useMemo(() => calculateProcessMetrics(displaySteps), [displaySteps]);
  const bottleneck = metrics.slowestWaitingStep;
  const savedMinutes = bottleneck ? (bottleneck.waitMinutes * reduction) / 100 : 0;
  const optimizedMinutes = Math.max(0, metrics.cycleMinutes - savedMinutes);
  const improvementPercent =
    metrics.cycleMinutes > 0 ? (savedMinutes / metrics.cycleMinutes) * 100 : 0;
  const maximumDuration = Math.max(
    1,
    ...displaySteps.map((s) => s.workMinutes + s.waitMinutes),
  );

  function chooseProcess(id: string) {
    const result = saveSelectedProcessId(id);
    if (result) {
      setState(result);
      setSelectionError(false);
      setReduction(50);
    } else {
      setSelectionError(true);
      reload();
    }
  }

  return (
    <main className="min-h-screen bg-[#080d18] text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-[1600px]">
        <aside className="hidden w-64 shrink-0 border-r border-white/10 bg-[#0d1423] p-7 lg:block">
          <Link href="/" className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-400 font-black text-slate-950">FX</div>
            <div>
              <p className="font-bold tracking-wide">FRICTION</p>
              <p className="text-xs tracking-[0.3em] text-cyan-400">X-RAY</p>
            </div>
          </Link>
          <nav aria-label="Навигация" className="mt-14 space-y-3 text-sm">
            <p className="text-xs uppercase tracking-widest text-slate-500">Рабочая область</p>
            <div aria-current="page" className="rounded-lg border border-cyan-400/20 bg-cyan-400/10 px-4 py-3 font-semibold text-cyan-300">Аналитика процессов</div>
            <Link href="/processes" className="block rounded-lg px-4 py-3 text-slate-300 transition hover:bg-white/10 hover:text-white">Конструктор процессов ↗</Link>
            <Link href="/data" className="block rounded-lg px-4 py-3 text-slate-300 transition hover:bg-white/10 hover:text-white">Центр данных ↗</Link>
            <Link href="/reports" className="block rounded-lg px-4 py-3 text-slate-300 transition hover:bg-white/10 hover:text-white">Экономика и отчёты ↗</Link>
          </nav>
          <div className="mt-16 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm">
            <p className="font-semibold text-cyan-300">Prototype v0.5</p>
            <p className="mt-2 text-slate-400">Конструктор + анализ CSV-журналов.</p>
          </div>
        </aside>

        <section className="min-w-0 flex-1 p-5 md:p-10">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-8">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.25em] text-cyan-400">Process Intelligence / Overview</p>
              <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Аналитика процессов</h1>
              <p className="mt-3 text-sm text-slate-400">Анализ сохранённых этапов и моделирование улучшений</p>
            </div>
            <div className="flex flex-wrap gap-2"><Link href="/processes" className="rounded-xl border border-white/15 px-4 py-3 text-sm font-semibold hover:bg-white/10">Редактировать процессы ↗</Link><Link href="/data" className="rounded-xl border border-cyan-400/40 bg-cyan-400/10 px-4 py-3 text-sm font-semibold text-cyan-200 hover:bg-cyan-400/20">Центр данных ↗</Link></div>
          </header>

          {status === "loading" && (
            <p role="status" className="mt-10 text-slate-400">Загрузка процессов из браузера...</p>
          )}

          {status !== "loading" && (status !== "ok" || !process) && (
            <div className="mt-8 rounded-2xl border border-dashed border-white/15 bg-[#111b2d] p-8 md:p-12">
              <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">Нет доступного процесса</p>
              <h2 className="mt-3 text-2xl font-bold">Начните с конструктора процессов</h2>
              <p className="mt-3 max-w-xl text-sm leading-7 text-slate-400">
                {status === "invalid"
                  ? "Сохранённые данные имеют неверный формат. Мы не изменяли и не удаляли их."
                  : status === "unavailable"
                    ? "Браузер не разрешает читать локальные данные. Проверьте настройки хранения сайта."
                    : "Создайте процесс и добавьте этапы на странице конструктора. Затем вернитесь сюда для анализа."}
              </p>
              <Link href="/processes" className="mt-6 inline-block rounded-xl bg-cyan-400 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-cyan-300">Открыть конструктор →</Link>
              <p className="mt-4 text-xs text-slate-500">Для отображения сохранённых данных используйте тот же браузер и адрес сайта.</p>
            </div>
          )}

          {status === "ok" && process && (
            <>
              <div className="mt-8 flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
                <div className="min-w-0 flex-1">
                  <label htmlFor="selected-process" className="block text-xs font-semibold uppercase tracking-wider text-slate-400">Активный процесс</label>
                  <select
                    id="selected-process"
                    value={process.id}
                    onChange={(event: ChangeEvent<HTMLSelectElement>) => chooseProcess(event.target.value)}
                    className="mt-2 w-full max-w-xl rounded-xl border border-white/15 bg-[#080d18] px-4 py-3 text-sm font-semibold text-white focus:border-cyan-400 focus:outline-none"
                  >
                    {state?.processes.map((item) => <option key={item.id} value={item.id}>{item.name || "Без названия"}</option>)}
                  </select>
                  {selectionError && <p role="alert" className="mt-2 text-xs text-rose-300">Не удалось сохранить выбор процесса. Проверьте настройки браузера.</p>}
                </div>
                <div className="flex flex-col items-start gap-2 sm:items-end">
                  <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${importedStats ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300" : "border-amber-400/30 bg-amber-400/10 text-amber-300"}`}>
                    {importedStats ? `ПО ЖУРНАЛУ CSV · ${importedStats.caseCount} заявок` : "ВВЕДЁННЫЕ ОЦЕНКИ"}
                  </span>
                  <span className="text-xs text-slate-400">{process.steps.length} этапов · локальное хранение</span>
                </div>
              </div>

              {dataStale && (
                <p role="status" className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-200">После импорта CSV состав этапов изменился. Пока используются значения конструктора. Повторно загрузите CSV в <Link className="underline" href="/data">Центре данных</Link>.</p>
              )}
              {!importedStats && !dataStale && (
                <p className="mt-4 text-xs text-slate-400">Сейчас используются ручные значения конструктора. <Link className="font-semibold text-cyan-300" href="/data">Загрузить CSV-журнал →</Link></p>
              )}
              {importedStats && (
                <p className="mt-4 text-xs text-emerald-300">Показаны средние значения по {importedStats.caseCount} завершённым заявкам из CSV «{dataset?.fileName}». Источник может содержать демонстрационные записи.</p>
              )}
              <div className="mt-5 grid gap-4 md:grid-cols-3">
                {[
                  { label: importedStats ? "Среднее время цикла" : "Текущее время цикла", value: `${format(metrics.cycleMinutes)} мин`, detail: "Работа + ожидание" },
                  { label: "После улучшения", value: `${format(optimizedMinutes)} мин`, detail: "Расчётный сценарий" },
                  { label: "Сокращение времени", value: `${format(improvementPercent)}%`, detail: `${format(savedMinutes)} мин на заявку` },
                ].map((card) => (
                  <div key={card.label} className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
                    <p className="text-sm text-slate-400">{card.label}</p>
                    <p className="mt-4 text-3xl font-bold tracking-tight text-white">{card.value}</p>
                    <p className="mt-2 text-xs text-cyan-300">{card.detail}</p>
                  </div>
                ))}
              </div>

              <div className="mt-6 grid items-start gap-6 xl:grid-cols-[1.4fr_1fr]">
                <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
                  <h2 className="text-xl font-bold">Карта процесса</h2>
                  <p className="mt-2 text-sm text-slate-400">{process.name || "Без названия"}</p>
                  {process.description && <p className="mt-1 text-xs text-slate-500">{process.description}</p>}
                  <div className="mt-7 space-y-6">
                    {displaySteps.map((step) => {
                      const duration = step.workMinutes + step.waitMinutes;
                      const workRatio = duration ? (step.workMinutes / duration) * 100 : 0;
                      return (
                        <div key={step.id}>
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                            <span className="font-medium">{step.name || "Без названия"}</span>
                            <span className="font-mono text-cyan-300">{format(duration)} мин</span>
                          </div>
                          <div className="h-3 overflow-hidden rounded-full bg-white/10">
                            <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${(duration / maximumDuration) * 100}%` }}>
                              <div className="h-full bg-cyan-400" style={{ width: `${workRatio}%` }} />
                              <div className="h-full flex-1 bg-orange-400" />
                            </div>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-500">
                            <span>Работа: {format(step.workMinutes)} мин</span>
                            <span>Ожидание: {format(step.waitMinutes)} мин</span>
                          </div>
                        </div>
                      );
                    })}
                    {!displaySteps.length && <p className="rounded-xl border border-dashed border-white/15 p-6 text-sm text-slate-400">Добавьте этапы в конструкторе процессов.</p>}
                  </div>
                  <div className="mt-8 flex flex-wrap gap-5 border-t border-white/10 pt-5 text-xs text-slate-400">
                    <span><span className="mr-2 text-cyan-400">●</span>Работа: {format(metrics.workMinutes)} мин</span>
                    <span><span className="mr-2 text-orange-400">●</span>Ожидание: {format(metrics.waitMinutes)} мин</span>
                    <span>Доля ожидания: {format(metrics.waitingPercentage)}%</span>
                  </div>
                  <Link href="/processes" className="mt-6 inline-block text-sm font-semibold text-cyan-300 hover:text-cyan-200">Изменить этапы в конструкторе →</Link>
                </section>

                <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
                  <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">Simulation Lab</p>
                  <h2 className="mt-3 text-xl font-bold">Моделирование улучшений</h2>
                  <p className="mt-3 text-sm leading-6 text-slate-400">Изменяйте гипотетическое сокращение самого длительного ожидания. Исходные данные процесса не меняются.</p>
                  {bottleneck ? (
                    <div className="mt-7 rounded-xl border border-orange-400/20 bg-orange-400/5 p-4">
                      <p className="text-xs text-orange-300">Самое длительное ожидание</p>
                      <p className="mt-2 font-semibold">{bottleneck.name || "Без названия"}</p>
                      <p className="mt-1 text-sm text-slate-400">{format(bottleneck.waitMinutes)} мин</p>
                    </div>
                  ) : (
                    <div className="mt-7 rounded-xl border border-white/10 p-4 text-sm text-slate-400">Добавьте хотя бы один этап для симуляции.</div>
                  )}
                  <label className="mt-8 block text-sm">
                    <span className="flex justify-between gap-3"><span>Сокращение ожидания</span><span className="font-bold text-cyan-300">{reduction}%</span></span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      value={reduction}
                      disabled={!bottleneck}
                      onChange={(event: ChangeEvent<HTMLInputElement>) => setReduction(Number(event.target.value))}
                      className="mt-5 w-full accent-cyan-400 disabled:opacity-40"
                    />
                  </label>
                  <div className="mt-8 rounded-xl bg-[#080d18] p-5">
                    <p className="text-xs text-slate-400">Потенциальная экономия времени</p>
                    <p className="mt-3 text-3xl font-bold text-emerald-400">{format(savedMinutes)} мин</p>
                    <p className="mt-2 text-xs text-slate-500">Математическая оценка, а не фактическая экономия</p>
                  </div>
                  <button type="button" onClick={() => setReduction(50)} className="mt-6 w-full rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold transition hover:bg-white/10">Сбросить сценарий</button>
                </section>
              </div>
              <p className="mt-8 text-center text-xs text-slate-500">Friction X-Ray · Учебный прототип v0.5 · Данные хранятся в этом браузере · Сценарии улучшения пока не сохраняются</p>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
