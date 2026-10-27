"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { listCloudProcesses } from "@/lib/cloud-editor";
import {
  analyzeCsv, exampleCsv, stepSignature, summarizeEvents,
  type EventDataset,
} from "@/lib/event-analysis";
import { deleteCloudDataset, loadCloudDataset, saveCloudDataset, datasetCompatible } from "@/lib/cloud-datasets";
import type { BusinessProcess } from "@/types/process";
import { CloudShell } from "@/components/cloud-shell";
import { getPreferredCloudProcessId, setPreferredCloudProcessId } from "@/lib/cloud-selection";
import { writeCloudSourcePreference } from "@/lib/cloud-source";
import { exampleCsvWithDifference } from "@/lib/demo-csv-variation";

const btn = "rounded-xl border border-white/20 px-4 py-3 text-sm font-semibold hover:bg-white/10 disabled:opacity-50";
const fmt = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);

function download(text: string, name: string, contentType: string) {
  const url = URL.createObjectURL(new Blob([text], { type: contentType }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function CloudDataPage() {
  const supabase = useMemo(() => createClient(), []);
  const [processes, setProcesses] = useState<BusinessProcess[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [stored, setStored] = useState<EventDataset | null>(null);
  const [pending, setPending] = useState<EventDataset | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [status, setStatus] = useState("Загрузка...");
  const [signedOut, setSignedOut] = useState(false);
  const [ownerId, setOwnerId] = useState("");
  const [busy, setBusy] = useState(false);

  const selected = processes.find(p => p.id === selectedId) ?? null;
  const compatible = Boolean(selected && stored && datasetCompatible(selected, stored));
  const summary = selected && stored && compatible ? summarizeEvents(selected.steps, stored.entries) : null;

  const loadAll = useCallback(async () => {
    setBusy(true);
    try {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (error) throw error;
      if (!user) {
        setSignedOut(true); setOwnerId("");
        setProcesses([]);
        setStatus("Войдите через /login, чтобы работать с PostgreSQL.");
        return;
      }
      setSignedOut(false); setOwnerId(user.id);
      const rows = await listCloudProcesses(supabase);
      setProcesses(rows);
      setSelectedId(prev => {
        const preferred = prev || getPreferredCloudProcessId();
        return rows.some(p => p.id === preferred) ? preferred : (rows[0]?.id ?? "");
      });
      setStatus(`Из PostgreSQL загружено процессов: ${rows.length}.`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Ошибка загрузки процессов.");
    } finally { setBusy(false); }
  }, [supabase]);

  useEffect(() => { void loadAll(); }, [loadAll]);

  useEffect(() => {
    let active = true;
    setPending(null); setErrors([]); setStored(null);
    if (!selectedId) return;
    void loadCloudDataset(supabase, selectedId).then(dataset => {
      if (active) setStored(dataset);
    }).catch(e => {
      if (active) setStatus(e instanceof Error ? e.message : "Ошибка загрузки CSV из PostgreSQL.");
    });
    return () => { active = false; };
  }, [selectedId, supabase]);

  async function fileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !selected) return;
    setErrors([]); setPending(null);
    if (file.size > 300_000) { setErrors(["Файл превышает 300 КБ."]); return; }
    try {
      const parsed = analyzeCsv(await file.text(), selected.steps);
      if (!parsed.ok) { setErrors(parsed.errors); return; }
      setPending({ processId: selected.id, stepSignature: stepSignature(selected.steps), fileName: file.name,
        importedAt: new Date().toISOString(), entries: parsed.events });
      setStatus(`Проверено заявок: ${parsed.caseCount}. Данные ещё НЕ сохранены в облако.`);
    } catch (err) { setErrors([err instanceof Error ? err.message : "Не удалось прочитать файл."]); }
  }

  async function save() {
    if (!selected || !pending || busy) return;
    if (stored && !window.confirm("Заменить прежний CSV-журнал для этого процесса? Сначала скачайте резервную копию.")) return;
    setBusy(true);
    try {
      await saveCloudDataset(supabase, selected, pending);
      setStored(await loadCloudDataset(supabase, selected.id));
      setPending(null);
      if (ownerId) writeCloudSourcePreference(ownerId, selected.id, "csv");
      setPreferredCloudProcessId(selected.id);
      setStatus("CSV сохранён и проверен. Источник CSV выбран для панели управления.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Не удалось сохранить CSV.");
    } finally { setBusy(false); }
  }

  async function remove() {
    if (!selected || !stored || busy) return;
    if (!window.confirm("Удалить облачный журнал этого процесса? Перед удалением сохраните резервную копию.")) return;
    setBusy(true);
    try {
      await deleteCloudDataset(supabase, selected.id);
      setStored(null);
      setStatus("Облачный CSV-журнал удалён. Этапы и процессы сохранены.");
    } catch (e) { setStatus(e instanceof Error ? e.message : "Ошибка удаления."); }
    finally { setBusy(false); }
  }

  return (
    <CloudShell active="data" eyebrow="Cloud Data Center" title="Центр данных PostgreSQL"
      description="Проверка и хранение CSV-журналов, связанных с облачными процессами"
      actions={<button onClick={() => void loadAll()} disabled={busy} className={btn}>↻ Обновить процессы</button>}>
      <p role="status" className="mt-5 text-sm text-slate-300">{status}</p>
      {signedOut ? <Link className="mt-5 inline-block rounded-xl bg-cyan-400 p-3 font-semibold text-slate-950" href="/login">Войти в систему</Link> : (
        <>
          <section className="mt-6 rounded-2xl border border-white/10 bg-[#111b2d] p-6">
            <label className="block text-sm text-slate-300">Выберите процесс из PostgreSQL
              <select value={selectedId} onChange={e => { setSelectedId(e.target.value); setPreferredCloudProcessId(e.target.value); }}
                className="mt-3 w-full rounded-xl border border-white/20 bg-[#080d18] p-3 text-white">
                {processes.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <p className="mt-3 text-xs text-slate-400">Источник данных: PostgreSQL. Файлы содержат только демонстрационные case_id; не загружайте ФИО или другие персональные данные.</p>
          </section>
          {selected && <>
            <section className="mt-5 grid gap-5 xl:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
                <h2 className="text-xl font-semibold">Импорт CSV</h2>
                <p className="mt-2 text-sm text-slate-400">Формат: case_id, arrived_at, step_name, started_at, finished_at. Проверяются даты, пересечения и совпадение этапов.</p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <button type="button" className={btn} onClick={() => download(exampleCsv(selected.steps), "friction-xray-example.csv", "text/csv;charset=utf-8")}>Скачать пример CSV</button>
                  <button type="button" className={btn} onClick={() => download(exampleCsvWithDifference(selected.steps), "friction-xray-different-demo.csv", "text/csv;charset=utf-8")}>Скачать CSV с отличиями (демо)</button>
                  <label className="cursor-pointer rounded-xl bg-cyan-400 px-4 py-3 text-sm font-bold text-slate-950">
                    Выбрать CSV-файл
                    <input type="file" accept=".csv,text/csv" className="sr-only" onChange={e => void fileSelected(e)}/>
                  </label>
                </div>
                <p className="mt-3 text-xs leading-5 text-amber-200">Первый CSV специально повторяет оценки конструктора, поэтому числа могут не измениться. Вариант «с отличиями» добавляет 6 минут ожидания к последнему этапу в каждой демонстрационной заявке. Это синтетические данные, а не реальные измерения. Перед заменой прежнего журнала скачайте его резервную копию.</p>
                {errors.length > 0 && <div role="alert" className="mt-5 rounded-xl border border-rose-400/30 bg-rose-400/10 p-4 text-sm text-rose-200">
                  {errors.map((message, i) => <p key={i}>{message}</p>)}
                </div>}
                {pending && <div className="mt-5 rounded-xl border border-cyan-400/20 bg-cyan-400/5 p-4">
                  <p className="font-semibold text-cyan-200">Готово к сохранению: {pending.fileName}</p>
                  <p className="mt-2 text-sm text-slate-300">Проверено строк: {pending.entries.length}. Заявок: {new Set(pending.entries.map(e => e.caseId)).size}.</p>
                  <button disabled={busy} onClick={() => void save()} className="mt-4 rounded-xl bg-emerald-400 px-4 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">Сохранить проверенные данные в облако</button>
                </div>}
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
                <h2 className="text-xl font-semibold">Сохранённый облачный журнал</h2>
                {!stored ? <p className="mt-5 text-sm text-slate-400">Журнал для этого процесса пока не сохранён.</p> : <>
                  <p className="mt-4 break-all text-sm text-slate-300">{stored.fileName}</p>
                  <p className="mt-2 text-xs text-slate-400">Импортирован: {stored.importedAt}</p>
                  {!compatible ? <p className="mt-4 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">Этапы процесса изменились. Журнал устарел и не участвует в расчётах. Загрузите новый CSV.</p> : summary && <>
                    <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                      <div className="rounded-lg bg-[#080d18] p-4">Заявок: <strong>{summary.caseCount}</strong></div>
                      <div className="rounded-lg bg-[#080d18] p-4">Средний цикл: <strong>{fmt(summary.averageCycleMinutes)} мин</strong></div>
                      <div className="rounded-lg bg-[#080d18] p-4">Работа: <strong>{fmt(summary.averageWorkMinutes)} мин</strong></div>
                      <div className="rounded-lg bg-[#080d18] p-4">Ожидание: <strong>{fmt(summary.averageWaitMinutes)} мин</strong></div>
                    </div>
                  </>}
                  <div className="mt-5 flex flex-wrap gap-3">
                    {compatible && <Link href="/" className={btn}>Открыть панель с CSV →</Link>}
                    <button className={btn} onClick={() => download(JSON.stringify(stored, null, 2), "friction-xray-cloud-dataset-backup.json", "application/json")}>Скачать резервную копию JSON</button>
                    <button className={`${btn} text-rose-300`} disabled={busy} onClick={() => void remove()}>Удалить журнал</button>
                  </div>
                </>}
              </div>
            </section>
            <div className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5 text-sm text-slate-300">
              <p>После сохранения откройте <Link href="/" className="text-cyan-300 underline">панель управления</Link> или <Link href="/cloud-reports" className="text-cyan-300 underline">экономический отчёт</Link>. Там можно выбрать источник расчётов: оценки этапов или проверенный CSV-журнал.</p>
            </div>
          </>}
        </>
      )}
    </CloudShell>
  );
}
