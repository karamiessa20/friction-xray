"use client";

import Link from "next/link";
import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from "react";
import { analyzeCsv, exampleCsv, MAX_CSV_BYTES, stepSignature, summarizeEvents, type CsvParseResult, type EventDataset } from "@/lib/event-analysis";
import { deleteEventDataset, readEventDatasets, saveEventDataset, type EventStorageResult } from "@/lib/event-storage";
import { PROCESS_STORAGE_KEY, readProcessStorage, saveSelectedProcessId, type StoredProcessState } from "@/lib/process-storage";

const fmt = (value: number) => Number(value.toFixed(2)).toLocaleString("ru-RU");
type Preview = { fileName: string; result: CsvParseResult };

export default function DataCenterPage() {
  const [processState, setProcessState] = useState<StoredProcessState | null>(null);
  const [processStatus, setProcessStatus] = useState("loading");
  const [selectedId, setSelectedId] = useState("");
  const [datasets, setDatasets] = useState<Record<string, EventDataset>>({});
  const [storageStatus, setStorageStatus] = useState<EventStorageResult["status"]>("missing");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState("");

  const load = useCallback(() => {
    const result = readProcessStorage();
    setProcessStatus(result.status);
    const saved = result.status === "ok" ? result.data : null;
    setProcessState(saved);
    setSelectedId((prev) => saved?.processes.some((p) => p.id === prev) ? prev : saved?.selectedId || saved?.processes[0]?.id || "");
    const read = readEventDatasets();
    setStorageStatus(read.status);
    setDatasets(read.status === "ok" ? read.datasets : {});
  }, []);

  useEffect(() => {
    load();
    const onStorage = (event: StorageEvent) => {
      if (event.key === PROCESS_STORAGE_KEY || event.key === "friction-xray-event-data-v1" || event.key === null) load();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", load);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", load);
    };
  }, [load]);

  const process = processState?.processes.find((item) => item.id === selectedId) ?? null;
  const dataset = process ? datasets[process.id] : undefined;
  const stale = Boolean(dataset && process && dataset.stepSignature !== stepSignature(process.steps));
  const storedStats = useMemo(() => {
    if (!dataset || !process || stale) return null;
    return summarizeEvents(process.steps, dataset.entries);
  }, [process, dataset, stale]);
  const previewStats = useMemo(() => {
    if (!process || !preview || !preview.result.ok) return null;
    return summarizeEvents(process.steps, preview.result.events);
  }, [preview, process]);

  function selectProcess(id: string) {
    setSelectedId(id);
    setPreview(null);
    setMessage("");
    saveSelectedProcessId(id);
  }

  function downloadExample() {
    if (!process || !process.steps.length) return;
    const blob = new Blob([exampleCsv(process.steps)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "friction-xray-example.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !process) return;
    setMessage("");
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setPreview({ fileName: file.name, result: { ok: false, errors: ["Выберите файл с расширением .csv."] } });
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setPreview({ fileName: file.name, result: { ok: false, errors: ["Файл превышает ограничение 300 КБ."] } });
      return;
    }
    try {
      const text = await file.text();
      setPreview({ fileName: file.name, result: analyzeCsv(text, process.steps) });
    } catch {
      setPreview({ fileName: file.name, result: { ok: false, errors: ["Не удалось прочитать файл."] } });
    }
  }

  function importPreview() {
    if (!process || !preview || !preview.result.ok) return;
    if (dataset && !window.confirm(`Заменить ранее импортированный CSV для «${process.name}»?`)) return;
    const next: EventDataset = {
      processId: process.id,
      stepSignature: stepSignature(process.steps),
      fileName: preview.fileName,
      importedAt: new Date().toISOString(),
      entries: preview.result.events,
    };
    const status = saveEventDataset(next);
    if (status !== "ok") {
      setMessage(status === "quota" ? "Не хватило места в локальном хранилище браузера." : "Сохранение невозможно: проверьте доступ к локальным данным. Существующие данные не изменены.");
      return;
    }
    setPreview(null);
    load();
    setMessage("CSV успешно сохранён в этом браузере. Перейдите в аналитику для просмотра средних показателей.");
  }

  function removeDataset() {
    if (!process || !dataset || !window.confirm(`Удалить импортированный CSV для «${process.name}»? Данные конструктора останутся.`)) return;
    const status = deleteEventDataset(process.id);
    if (status === "ok") {
      setPreview(null);
      load();
      setMessage("Импортированные записи удалены. Этапы процесса сохранены.");
    } else {
      setMessage("Не удалось удалить CSV из хранилища браузера.");
    }
  }

  return (
    <main className="min-h-screen bg-[#080d18] p-5 text-slate-100 md:p-10">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-8">
          <div>
            <Link href="/" className="text-xs font-bold tracking-[.2em] text-cyan-400 hover:text-cyan-200">FX / FRICTION X-RAY</Link>
            <h1 className="mt-3 text-3xl font-bold md:text-4xl">Центр данных</h1>
            <p className="mt-2 text-sm text-slate-400">Импорт журналов выполнения процессов и контроль качества данных</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/" className="rounded-xl border border-white/15 px-4 py-3 text-sm hover:bg-white/10">← Аналитика</Link>
            <Link href="/processes" className="rounded-xl border border-cyan-400/30 px-4 py-3 text-sm text-cyan-300 hover:bg-cyan-400/10">Конструктор ↗</Link>
          </div>
        </header>

        <div className="mt-7 rounded-2xl border border-cyan-400/20 bg-cyan-400/5 p-5 text-sm leading-7 text-slate-300">
          <strong className="text-cyan-300">Как работает импорт:</strong> одна строка CSV — один этап одной заявки. Система вычисляет рабочее время по началу и завершению этапа, а ожидание — по промежутку между завершением предыдущего этапа (или поступлением заявки) и началом следующего. Данные должны описывать последовательный процесс. Время указано без часового пояса.
        </div>

        {processStatus !== "ok" || !processState?.processes.length ? (
          <div className="mt-7 rounded-2xl border border-dashed border-white/20 p-8 text-sm text-slate-300">Сначала <Link className="font-semibold text-cyan-300" href="/processes">создайте процесс с этапами</Link> в конструкторе. При ошибке чтения локальных данных проверьте тот же браузер и адрес сайта.</div>
        ) : (
          <>
            <section className="mt-7 rounded-2xl border border-white/10 bg-[#111b2d] p-6">
              <label className="text-sm font-semibold" htmlFor="process">1. Выберите процесс</label>
              <select
                id="process"
                value={selectedId}
                onChange={(event: ChangeEvent<HTMLSelectElement>) => selectProcess(event.target.value)}
                className="mt-3 w-full rounded-xl border border-white/15 bg-[#080d18] p-3 text-sm outline-none focus:border-cyan-400"
              >
                {processState.processes.map((p) => <option key={p.id} value={p.id}>{p.name || "Без названия"}</option>)}
              </select>
              <p className="mt-2 text-xs text-slate-400">Названия этапов в CSV должны точно совпадать с названиями в конструкторе.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {process?.steps.map((step, index) => <span key={step.id} className="rounded-lg border border-white/10 bg-[#080d18] px-3 py-2 text-xs text-slate-300">{index + 1}. {step.name}</span>)}
              </div>
            </section>

            <div className="mt-6 grid gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
                <h2 className="text-xl font-bold">2. Подготовьте CSV</h2>
                <p className="mt-3 text-sm leading-6 text-slate-400">Скачайте пример для выбранного процесса и изучите структуру. Демонстрационный файл содержит 3 заявки, сформированные на основе текущих длительностей этапов.</p>
                <button
                  type="button"
                  disabled={!process?.steps.length}
                  onClick={downloadExample}
                  className="mt-5 w-full rounded-xl bg-cyan-400 p-3 font-bold text-slate-950 hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  ↓ Скачать пример CSV
                </button>
                <p className="mt-3 text-xs leading-5 text-slate-500">Шаблон содержит синтетические данные, а не реальные наблюдения. Для эксперимента его можно загрузить обратно.</p>
                <div className="mt-6 overflow-auto rounded-lg bg-[#080d18] p-4 font-mono text-xs leading-6 text-slate-300">
                  case_id;arrived_at;step_name;started_at;finished_at
                  <br />DEMO-1;2026-10-20T09:00:00;...;...;...
                </div>
              </section>

              <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
                <h2 className="text-xl font-bold">3. Загрузите и проверьте</h2>
                <p className="mt-3 text-sm leading-6 text-slate-400">Поддерживаются CSV с разделителем «;» или «,», кодировка UTF-8, до 300 КБ и 1200 строк данных. Перед сохранением выполняется проверка всех заявок.</p>
                <label className="mt-5 block rounded-xl border border-dashed border-cyan-400/40 bg-cyan-400/5 p-5 text-center text-sm font-semibold text-cyan-300">
                  Выбрать CSV-файл
                  <input type="file" accept=".csv,text/csv" onChange={onFile} className="mt-3 block w-full cursor-pointer text-xs text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-cyan-400 file:px-3 file:py-2 file:font-semibold file:text-slate-950" />
                </label>
                {storageStatus === "invalid" && <p role="alert" className="mt-4 text-sm text-rose-300">Хранилище CSV повреждено: новые данные не заменят существующие. Требуется диагностика.</p>}
                {message && <p role="status" className="mt-4 rounded-lg border border-white/10 p-3 text-sm text-cyan-200">{message}</p>}
                {preview && (
                  <div className="mt-5 space-y-3">
                    <p className="break-all text-xs text-slate-400">Файл: {preview.fileName}</p>
                    {preview.result.ok ? (
                      <>
                        <p className="font-semibold text-emerald-400">✓ Проверка пройдена: {preview.result.caseCount} заявок, {preview.result.events.length} событий</p>
                        {previewStats && <p className="text-sm text-slate-300">Средний цикл: {fmt(previewStats.averageCycleMinutes)} мин · ожидание: {fmt(previewStats.averageWaitMinutes)} мин</p>}
                        <button type="button" onClick={importPreview} className="w-full rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400">Сохранить проверенные данные</button>
                      </>
                    ) : (
                      <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4">
                        <p className="font-semibold text-rose-300">Обнаружены ошибки — сохранение заблокировано</p>
                        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs leading-5 text-rose-200">
                          {preview.result.errors.map((error, index) => <li key={index}>{error}</li>)}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>

            <section className="mt-6 rounded-2xl border border-white/10 bg-[#111b2d] p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold">Сохранённый набор данных</h2>
                  <p className="mt-2 text-xs text-slate-400">Данные доступны только в этом браузере и по тому же адресу сайта.</p>
                </div>
                {dataset && <button type="button" onClick={removeDataset} className="rounded-lg border border-rose-500/40 px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/10">Удалить импортированный CSV</button>}
              </div>
              {dataset ? (
                <>
                  <p className="mt-4 break-words text-sm text-slate-300">{dataset.fileName} · загружено: {new Date(dataset.importedAt).toLocaleString("ru-RU")}</p>
                  {stale ? (
                    <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-200">Состав или названия этапов изменились после импорта. Набор не используется в аналитике. Скачайте новый шаблон, поправьте файл и импортируйте снова.</p>
                  ) : storedStats ? (
                    <>
                      <div className="mt-5 grid gap-3 sm:grid-cols-4">
                        {[
                          ["Заявки", storedStats.caseCount.toString()],
                          ["Средний цикл", `${fmt(storedStats.averageCycleMinutes)} мин`],
                          ["Средняя работа", `${fmt(storedStats.averageWorkMinutes)} мин`],
                          ["Среднее ожидание", `${fmt(storedStats.averageWaitMinutes)} мин`],
                        ].map(([label, value]) => <div key={label} className="rounded-xl bg-[#080d18] p-4"><p className="text-xs text-slate-400">{label}</p><p className="mt-2 text-xl font-bold">{value}</p></div>)}
                      </div>
                      <div className="mt-5 overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="border-b border-white/15 text-slate-400"><tr><th className="py-3">Этап</th><th className="py-3">Работа, мин</th><th className="py-3">Ожидание, мин</th></tr></thead>
                          <tbody>{storedStats.stageAverages.map((stage) => <tr key={stage.id} className="border-b border-white/10"><td className="py-3">{stage.name}</td><td className="py-3">{fmt(stage.workMinutes)}</td><td className="py-3">{fmt(stage.waitMinutes)}</td></tr>)}</tbody>
                        </table>
                      </div>
                      <Link href="/" className="mt-6 inline-block rounded-lg border border-cyan-400/30 px-4 py-3 text-sm font-semibold text-cyan-300 hover:bg-cyan-400/10">Открыть аналитику →</Link>
                    </>
                  ) : <p className="mt-3 text-sm text-amber-300">Не удалось вычислить показатели.</p>}
                </>
              ) : <p className="mt-4 text-sm text-slate-400">Для выбранного процесса пока нет импортированных CSV-данных.</p>}
              <p className="mt-6 border-t border-white/10 pt-4 text-xs leading-6 text-slate-500">Сбор персональных данных не предусмотрен. Не загружайте имена, телефоны или другую конфиденциальную информацию. Показатели по CSV — средние по полностью завершённым заявкам. Файл должен содержать один проход каждого этапа на заявку.</p>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
