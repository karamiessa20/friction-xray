"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { calculateProcessMetrics } from "@/lib/process-metrics";
import { deleteCloudProcess, listCloudProcesses, saveCloudProcess } from "@/lib/cloud-editor";
import type { BusinessProcess, ProcessStep } from "@/types/process";

// FX_PROCESS_CREATION_UX_V256 — clear create/save states; database implementation unchanged.
const fmt = (n: number) => Number(n.toFixed(2)).toLocaleString("ru-RU");
const makeId = () => `fx-${crypto.randomUUID()}`;

export default function CloudProcessesPage() {
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<BusinessProcess[]>([]);
  const [draft, setDraft] = useState<BusinessProcess | null>(null);
  const [snapshot, setSnapshot] = useState("");
  const [isNew, setIsNew] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("Подключение к облачной базе данных...");
  const [error, setError] = useState(false);

  const dirty = draft !== null && (isNew || JSON.stringify(draft) !== snapshot);
  const metrics = calculateProcessMetrics(draft?.steps ?? []);

  const load = useCallback(async (currentId?: string) => {
    const { data, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (!data.user) {
      setSignedIn(false);
      setItems([]);
      setDraft(null);
      setSnapshot("");
      setIsNew(false);
      setNotice("Сначала авторизуйтесь через /login.");
      return;
    }
    setSignedIn(true);
    const next = await listCloudProcesses(supabase);
    setItems(next);
    const target = next.find((p) => p.id === currentId) ?? next[0] ?? null;
    setDraft(target ? structuredClone(target) : null);
    setSnapshot(target ? JSON.stringify(target) : "");
    setIsNew(false);
    setNotice(`Загружено процессов: ${next.length}.`);
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    const initial = async () => {
      try { await load(); }
      catch (e) {
        if (!cancelled) { setError(true); setNotice(e instanceof Error ? e.message : "Ошибка загрузки."); }
      } finally { if (!cancelled) setBusy(false); }
    };
    void initial();
    return () => { cancelled = true; };
  }, [load]);

  function confirmDiscard(): boolean {
    return !dirty || window.confirm("Есть несохранённые изменения. Отменить их?");
  }

  function selectProcess(process: BusinessProcess) {
    if (busy || !confirmDiscard()) return;
    setDraft(structuredClone(process));
    setSnapshot(JSON.stringify(process));
    setIsNew(false);
    setError(false);
    setNotice(`Выбран процесс «${process.name}».`);
  }

  function startNew() {
    if (busy || !confirmDiscard()) return;
    setDraft({ id: makeId(), name: "", description: "", createdAt: new Date().toISOString(), isDemo: false, steps: [] });
    setSnapshot("");
    setIsNew(true);
    setError(false);
    setNotice("Заполните название процесса и добавьте хотя бы один этап. Затем нажмите «Создать процесс».");
  }

  function patch(p: Partial<BusinessProcess>) {
    setDraft((old) => old ? { ...old, ...p } : old);
  }

  function patchStep(id: string, update: Partial<ProcessStep>) {
    setDraft((old) => old ? {
      ...old,
      steps: old.steps.map((s) => s.id === id ? { ...s, ...update } : s),
    } : old);
  }

  function minutes(text: string): number {
    const value = Number(text);
    return Number.isFinite(value) ? Math.max(0, Math.min(100000, value)) : 0;
  }

  function addStep() {
    if (!draft) return;
    patch({ steps: [...draft.steps, { id: makeId(), name: "Новый этап", workMinutes: 0, waitMinutes: 0 }] });
  }

  function removeStep(id: string) {
    if (!draft || !window.confirm("Удалить этап из черновика? Изменение попадёт в облако только после сохранения.")) return;
    patch({ steps: draft.steps.filter((s) => s.id !== id) });
  }

  function moveStep(index: number, delta: number) {
    if (!draft) return;
    const dest = index + delta;
    if (dest < 0 || dest >= draft.steps.length) return;
    const reordered = [...draft.steps];
    [reordered[index], reordered[dest]] = [reordered[dest], reordered[index]];
    patch({ steps: reordered });
  }

  async function save() {
    if (!draft || busy || !signedIn) return;
    if (!draft.name.trim()) { setError(true); setNotice("Укажите название процесса."); return; }
    if (isNew && draft.steps.length === 0) { setError(true); setNotice("Добавьте хотя бы один этап, чтобы создать процесс."); return; }
    if (draft.steps.some((s) => !s.name.trim())) { setError(true); setNotice("Все этапы должны иметь названия."); return; }
    setBusy(true);
    setError(false);
    setNotice(isNew ? "Создание процесса..." : "Сохранение изменений...");
    try {
      const wasNew = isNew;
      const saved = await saveCloudProcess(supabase, draft, wasNew);
      const next = await listCloudProcesses(supabase);
      setItems(next);
      setDraft(structuredClone(saved));
      setSnapshot(JSON.stringify(saved));
      setIsNew(false);
      setNotice(wasNew ? "Процесс создан и сохранён." : "Изменения сохранены.");
    } catch (e) {
      setError(true);
      setNotice(`Ошибка: ${e instanceof Error ? e.message : "Неизвестная ошибка"}. Черновик на экране сохранён. Проверьте базу перед повтором.`);
    } finally { setBusy(false); }
  }

  async function removeCloud() {
    if (!draft || isNew || busy || !signedIn) return;
    if (!window.confirm(`Удалить процесс «${draft.name}» и все его этапы из облака? Локальные процессы на /processes не изменятся.`)) return;
    setBusy(true);
    setError(false);
    try {
      await deleteCloudProcess(supabase, draft.id);
      const next = await listCloudProcesses(supabase);
      setItems(next);
      setDraft(next[0] ? structuredClone(next[0]) : null);
      setSnapshot(next[0] ? JSON.stringify(next[0]) : "");
      setIsNew(false);
      setNotice("Процесс удалён из облака. Браузерные копии не изменены.");
    } catch (e) {
      setError(true);
      setNotice(e instanceof Error ? e.message : "Ошибка удаления.");
    } finally { setBusy(false); }
  }

  async function refresh() {
    if (busy || !confirmDiscard()) return;
    setBusy(true);
    setError(false);
    try { await load(draft?.id); }
    catch (e) { setError(true); setNotice(e instanceof Error ? e.message : "Ошибка загрузки."); }
    finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-[#080d18] px-4 py-8 text-slate-100 md:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <Link href="/" className="text-xs font-bold tracking-[0.2em] text-cyan-400">FX / FRICTION X-RAY</Link>
            <h1 className="mt-3 text-3xl font-bold">Облачный конструктор процессов</h1>
            <p className="mt-2 text-sm text-slate-400">v0.8 · Облачное хранение · Ручное сохранение</p>
          </div>
          <nav className="flex flex-wrap gap-2 text-sm">
            <Link className="rounded-lg border border-white/20 px-4 py-2 hover:bg-white/10" href="/processes">Локальная версия</Link>
            <Link className="rounded-lg border border-white/20 px-4 py-2 hover:bg-white/10" href="/cloud-sync">Перенос</Link>
            <Link className="rounded-lg border border-white/20 px-4 py-2 hover:bg-white/10" href="/login">Вход</Link>
          </nav>
        </header>
        <p className="mt-5 rounded-xl border border-amber-300/20 bg-amber-300/5 p-4 text-sm text-amber-200">
          Облачная версия независима от браузерной. Никакие изменения не отправляются в облако до нажатия кнопки сохранения. Для защиты от потери данных не редактируйте один процесс одновременно в двух вкладках.
        </p>
        <p role="status" className={`mt-4 break-words rounded-xl border p-4 text-sm ${error ? "border-rose-500/30 bg-rose-500/10 text-rose-200" : "border-cyan-400/20 bg-cyan-400/5 text-cyan-100"}`}>{notice}</p>
        {!signedIn && !busy ? (
          <Link href="/login" className="mt-5 inline-block rounded-lg bg-cyan-400 px-5 py-3 font-bold text-slate-950">Войти в систему</Link>
        ) : (
          <div className="mt-6 grid items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
            <aside className="rounded-2xl border border-white/10 bg-[#111b2d] p-5">
              <h2 className="font-bold">Облачные процессы ({items.length})</h2>
              <button type="button" disabled={busy} onClick={startNew} className="mt-4 w-full rounded-lg bg-cyan-400 px-4 py-3 font-bold text-slate-950 disabled:opacity-50">+ Новый процесс</button>
              <button type="button" disabled={busy} onClick={() => void refresh()} className="mt-2 w-full rounded-lg border border-white/20 px-4 py-3 text-sm hover:bg-white/10 disabled:opacity-50">Обновить список</button>
              <div className="mt-5 space-y-2">
                {items.map((item) => (
                  <button type="button" key={item.id} disabled={busy} onClick={() => selectProcess(item)} className={`w-full rounded-xl border p-3 text-left text-sm disabled:opacity-50 ${item.id === draft?.id && !isNew ? "border-cyan-400/50 bg-cyan-400/10" : "border-white/10 bg-[#080d18] hover:bg-white/10"}`}>
                    <span className="block break-words font-semibold">{item.name}</span>
                    <span className="mt-1 block text-xs text-slate-400">{item.steps.length} этапов · {fmt(item.steps.reduce((sum, s) => sum + s.workMinutes + s.waitMinutes, 0))} мин</span>
                  </button>
                ))}
              </div>
            </aside>
            <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-5 md:p-7">
              {!draft ? <p className="text-slate-400">Выберите процесс или создайте новый.</p> : (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-xl font-bold">{isNew ? "Новый процесс" : "Редактирование процесса"}</h2>
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${dirty ? "bg-amber-500/15 text-amber-200" : "bg-emerald-500/15 text-emerald-300"}`}>{dirty ? "Не сохранено" : "Сохранено в облаке"}</span>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="text-sm">Название процесса<input maxLength={100} value={draft.name} onChange={(e) => patch({ name: e.target.value })} className="mt-2 w-full rounded-lg border border-white/15 bg-[#080d18] px-3 py-3 outline-none focus:border-cyan-400"/></label>
                    <label className="text-sm">Описание<input maxLength={1000} value={draft.description} onChange={(e) => patch({ description: e.target.value })} className="mt-2 w-full rounded-lg border border-white/15 bg-[#080d18] px-3 py-3 outline-none focus:border-cyan-400"/></label>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    {[{label:"Работа",value:metrics.workMinutes},{label:"Ожидание",value:metrics.waitMinutes},{label:"Цикл",value:metrics.cycleMinutes}].map((m) => (
                      <div key={m.label} className="rounded-xl bg-[#080d18] p-4"><p className="text-xs text-slate-400">{m.label}</p><p className="mt-2 text-xl font-bold">{fmt(m.value)} мин</p></div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="font-bold">Этапы процесса</h3>
                    <button type="button" disabled={busy} onClick={addStep} className="rounded-lg bg-cyan-400 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50">+ Добавить этап</button>
                  </div>
                  <div className="space-y-3">
                    {draft.steps.map((step, index) => (
                      <div key={step.id} className="rounded-xl border border-white/10 bg-[#080d18] p-4">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400"><span>Этап {index + 1}</span>
                          <div className="flex gap-2">
                            <button type="button" disabled={busy || index === 0} onClick={() => moveStep(index, -1)} className="rounded-md border border-white/20 px-3 py-1 disabled:opacity-30" aria-label="Переместить этап вверх">↑</button>
                            <button type="button" disabled={busy || index === draft.steps.length - 1} onClick={() => moveStep(index, 1)} className="rounded-md border border-white/20 px-3 py-1 disabled:opacity-30" aria-label="Переместить этап вниз">↓</button>
                            <button type="button" disabled={busy} onClick={() => removeStep(step.id)} className="rounded-md border border-rose-500/40 px-3 py-1 text-rose-300 disabled:opacity-30">Удалить</button>
                          </div>
                        </div>
                        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_110px_110px]">
                          <label className="text-xs text-slate-400">Название этапа<input value={step.name} onChange={(e) => patchStep(step.id, { name: e.target.value })} className="mt-2 w-full rounded-lg border border-white/15 bg-[#111b2d] px-3 py-3 text-sm text-white"/></label>
                          <label className="text-xs text-slate-400">Работа, мин<input type="number" min="0" max="100000" step="0.001" value={step.workMinutes} onChange={(e) => patchStep(step.id, { workMinutes: minutes(e.target.value) })} className="mt-2 w-full rounded-lg border border-white/15 bg-[#111b2d] px-3 py-3 text-sm text-white"/></label>
                          <label className="text-xs text-slate-400">Ожидание, мин<input type="number" min="0" max="100000" step="0.001" value={step.waitMinutes} onChange={(e) => patchStep(step.id, { waitMinutes: minutes(e.target.value) })} className="mt-2 w-full rounded-lg border border-white/15 bg-[#111b2d] px-3 py-3 text-sm text-white"/></label>
                        </div>
                      </div>
                    ))}
                    {draft.steps.length === 0 && <p className="text-sm text-slate-400">Добавьте хотя бы один этап, чтобы сохранить процесс и перейти к анализу.</p>}
                  </div>
                  <div className="flex flex-wrap gap-3 border-t border-white/10 pt-6">
                    <button type="button" disabled={busy || !signedIn || !dirty || !draft.name.trim() || (isNew && draft.steps.length === 0) || draft.steps.some((s) => !s.name.trim())} onClick={() => void save()} className="rounded-lg bg-cyan-400 px-6 py-3 font-bold text-slate-950 disabled:opacity-40">{busy ? (isNew ? "Создание..." : "Сохранение...") : isNew ? "Создать процесс" : dirty ? "Сохранить изменения" : "Нет изменений"}</button>
                    {!isNew && <button type="button" disabled={busy} onClick={() => void removeCloud()} className="rounded-lg border border-rose-500/40 px-5 py-3 text-sm text-rose-300 disabled:opacity-40">Удалить из облака</button>}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
