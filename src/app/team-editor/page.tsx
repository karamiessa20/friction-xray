"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CloudShell } from "@/components/cloud-shell";
import { createClient } from "@/lib/supabase/client";
import { calculateProcessMetrics } from "@/lib/process-metrics";
import {
  getEditTargets, getEditDocument, listMembers, setMemberRole,
  saveTeamDocument, listEditLog, type EditTarget, type EditDocument,
  type AccessRow, type EditLogRow,
} from "@/lib/team-editor";

const btn = "rounded-xl border border-white/20 px-4 py-2.5 text-sm hover:bg-white/10 disabled:opacity-40";
const input = "w-full min-w-0 rounded-lg border border-white/15 bg-[#080d18] px-3 py-2.5 text-sm text-white focus:border-cyan-400 outline-none";
const fmt = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);
const targetKey = (t: EditTarget) => `${t.ownerId}|${t.processId}`;

export default function TeamEditorPage() {
  const client = useMemo(() => createClient(), []);
  const [targets, setTargets] = useState<EditTarget[]>([]);
  const [selected, setSelected] = useState("");
  const [draft, setDraft] = useState<EditDocument | null>(null);
  const [original, setOriginal] = useState("");
  const [members, setMembers] = useState<AccessRow[]>([]);
  const [history, setHistory] = useState<EditLogRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Загрузка облачных процессов...");
  const [error, setError] = useState(false);

  const selectedTarget = targets.find(t => targetKey(t) === selected) ?? null;
  const dirty = draft !== null && JSON.stringify(draft) !== original;
  const editable = draft?.role === "owner" || draft?.role === "editor";
  const metrics = calculateProcessMetrics(draft?.steps ?? []);

  const refreshTargets = useCallback(async () => {
    const rows = await getEditTargets(client);
    setTargets(rows);
    setSelected(current => rows.some(t => targetKey(t) === current) ? current : (rows[0] ? targetKey(rows[0]) : ""));
    if (!rows.length) { setDraft(null); setOriginal(""); }
    return rows;
  }, [client]);

  const fetchDocument = useCallback(async (target: EditTarget) => {
    const doc = await getEditDocument(client, target);
    const [roles, logs] = await Promise.all([listMembers(client, target), listEditLog(client, target)]);
    setDraft(doc); setOriginal(JSON.stringify(doc)); setMembers(roles); setHistory(logs);
    setMessage(`Загружена версия ${doc.revision}. Роль: ${doc.role}.`);
    setError(false);
  }, [client]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const rows = await getEditTargets(client);
        if (!alive) return;
        setTargets(rows);
        setSelected(rows[0] ? targetKey(rows[0]) : "");
        if (!rows.length) setMessage("Нет доступных процессов. Создайте или откройте доступ на /team.");
      } catch (e) { if (alive) { setError(true); setMessage(e instanceof Error ? e.message : "Ошибка подключения"); } }
    })();
    return () => { alive = false; };
  }, [client]);

  useEffect(() => {
    let alive = true;
    const t = targets.find(t => targetKey(t) === selected);
    if (!t) return;
    void (async () => {
      try {
        const doc = await getEditDocument(client, t);
        const [roles, logs] = await Promise.all([listMembers(client, t), listEditLog(client, t)]);
        if (alive) { setDraft(doc); setOriginal(JSON.stringify(doc)); setMembers(roles); setHistory(logs); setMessage(`Загружена версия ${doc.revision}. Роль: ${doc.role}.`); setError(false); }
      } catch(e) { if (alive) {setError(true);setMessage(e instanceof Error ? e.message : "Ошибка чтения");setDraft(null);} }
    })();
    return () => { alive = false; };
  }, [client, selected, targets]);

  function changeTarget(next: string) {
    if (dirty && !window.confirm("Несохранённые изменения будут потеряны. Переключить процесс?")) return;
    setDraft(null);setOriginal("");setSelected(next);
  }
  function patch<K extends keyof EditDocument>(field: K, value: EditDocument[K]) {
    setDraft(prev => prev ? {...prev, [field]: value} : prev);
  }
  function changeStep(i: number, field: "name" | "workMinutes" | "waitMinutes", value: string) {
    setDraft(prev => prev ? { ...prev, steps: prev.steps.map((s,j) =>
      j === i ? { ...s, [field]: field === "name" ? value : Number(value) } : s) } : prev);
  }
  function addStep() {
    setDraft(prev => prev ? { ...prev, steps: [...prev.steps,
      { id: `fx-${crypto.randomUUID()}`, name: "Новый этап", workMinutes: 0, waitMinutes: 0 }] } : prev);
  }
  function removeStep(i: number) {
    setDraft(prev => prev && prev.steps.length > 1 ? { ...prev, steps: prev.steps.filter((_,j) => j !== i) } : prev);
  }
  function moveStep(i: number, d: number) {
    setDraft(prev => {
      if (!prev) return prev;
      const next = [...prev.steps]; const target = i + d;
      if (target < 0 || target >= next.length) return prev;
      [next[i],next[target]] = [next[target],next[i]];
      return {...prev, steps: next};
    });
  }
  async function save(forbiddenProbe=false) {
    if (!draft || busy) return;
    setBusy(true);setError(false);
    try {
      if (!editable && !forbiddenProbe) throw new Error("Этот аккаунт может только читать.");
      const revision = await saveTeamDocument(client, draft);
      if (forbiddenProbe) throw new Error("ОПАСНО: разрешение записи было выдано. Проверьте RLS!");
      const reread = await getEditDocument(client, { ...draft });
      if (reread.revision !== revision) throw new Error("Версия на сервере отличается от ответа. Обновите вручную.");
      setDraft(reread);setOriginal(JSON.stringify(reread));
      setHistory(await listEditLog(client, reread));
      setMessage(`СОХРАНЕНО В POSTGRESQL · версия ${revision}.`);
    } catch(e) {
      setError(true);setMessage(e instanceof Error ? e.message : "Ошибка записи");
    } finally {setBusy(false);}
  }
  async function updateRole(memberId: string, role: "viewer" | "editor") {
    if (!selectedTarget || busy) return;
    if (!window.confirm(`Изменить роль участника на ${role}?`)) return;
    setBusy(true);setError(false);
    try {
      await setMemberRole(client, selectedTarget, memberId, role);
      setMembers(await listMembers(client, selectedTarget));
      setMessage(`Роль участника изменена: ${role}.`);
    } catch(e){setError(true);setMessage(e instanceof Error ? e.message : "Ошибка прав");}
    finally {setBusy(false);}
  }
  async function reload() {
    if (dirty && !window.confirm("Перезагрузка отменит несохранённые изменения. Продолжить?")) return;
    setBusy(true);setError(false);
    try {
      const rows = await refreshTargets();
      const t = rows.find(x=>targetKey(x) === selected) ?? rows[0];
      if (t) await fetchDocument(t);
    } catch(e){setError(true);setMessage(e instanceof Error ? e.message : "Ошибка обновления");}
    finally {setBusy(false);}
  }

  return <CloudShell active="team-editor" eyebrow="FRICTION X-RAY / V1.3" title="Совместное редактирование"
    description="Разрешения владельца · атомарное сохранение · версии и история действий"
    actions={<button className={btn} disabled={busy} onClick={()=>void reload()}>↻ Обновить из PostgreSQL</button>}>
    <p role="status" className={`mt-5 rounded-xl border p-4 text-sm ${error ? "border-rose-500/40 bg-rose-500/5 text-rose-200" : "border-white/10 bg-[#111b2d] text-slate-200"}`}>{message}</p>
    <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
      <label className="text-sm text-slate-300" htmlFor="fx-process-v13">Процесс</label>
      <select id="fx-process-v13" className={`${input} mt-2`} value={selected} onChange={e=>changeTarget(e.target.value)}>
        {targets.map(t=><option value={targetKey(t)} key={targetKey(t)}>{t.name} · {t.role}</option>)}
      </select>
      {!targets.length && <p className="mt-3 text-sm text-slate-400">Нет процессов. <Link className="text-cyan-300 underline" href="/team">Выдайте доступ в разделе «Командная работа»</Link>.</p>}
    </section>
    {draft && <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
      <section className="min-w-0 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-lg font-bold">Редактор процесса</h2><p className="text-xs text-slate-400">Роль: {draft.role} · версия {draft.revision}{dirty ? " · изменения не сохранены" : " · синхронизировано"}</p></div>
          <button className="rounded-lg bg-cyan-400 px-4 py-2 font-bold text-slate-950 disabled:opacity-40"
            disabled={!editable || busy || !dirty} onClick={()=>void save()}>Сохранить атомарно</button>
        </div>
        {!editable && <div className="mt-4 rounded-lg border border-amber-400/30 p-4 text-sm text-amber-200">
          Роль viewer: только чтение. <button className="mt-2 block underline" disabled={busy} onClick={()=>void save(true)}>Проверить запрет записи (без изменения данных)</button>
        </div>}
        <div className="mt-5 grid gap-3">
          <label className="text-sm">Название<input className={`${input} mt-1`} disabled={!editable||busy} value={draft.name} onChange={e=>patch("name",e.target.value)} maxLength={100}/></label>
          <label className="text-sm">Описание<textarea className={`${input} mt-1 min-h-20`} disabled={!editable||busy} value={draft.description} onChange={e=>patch("description",e.target.value)} maxLength={1000}/></label>
        </div>
        <div className="mt-5 space-y-3">{draft.steps.map((s,i)=><div key={s.id} className="rounded-xl border border-white/10 bg-[#080d18] p-4">
          <div className="mb-3 flex justify-between gap-2 text-xs text-slate-400"><span>Этап {i+1}</span><div className="flex gap-2">
            <button className={btn} disabled={!editable||busy||i===0} onClick={()=>moveStep(i,-1)}>↑</button>
            <button className={btn} disabled={!editable||busy||i===draft.steps.length-1} onClick={()=>moveStep(i,1)}>↓</button>
            <button className={btn} disabled={!editable||busy||draft.steps.length===1} onClick={()=>removeStep(i)}>Удалить</button>
          </div></div>
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_110px_110px]">
            <label className="text-xs">Название<input className={`${input} mt-1`} disabled={!editable||busy} value={s.name} onChange={e=>changeStep(i,"name",e.target.value)}/></label>
            <label className="text-xs">Работа, мин<input className={`${input} mt-1`} disabled={!editable||busy} type="number" min="0" max="100000" step="0.1" value={s.workMinutes} onChange={e=>changeStep(i,"workMinutes",e.target.value)}/></label>
            <label className="text-xs">Ожидание, мин<input className={`${input} mt-1`} disabled={!editable||busy} type="number" min="0" max="100000" step="0.1" value={s.waitMinutes} onChange={e=>changeStep(i,"waitMinutes",e.target.value)}/></label>
          </div></div>)}</div>
        <button className={`${btn} mt-4`} disabled={!editable||busy||draft.steps.length>=150} onClick={addStep}>+ Добавить этап</button>
        <div className="mt-5 grid grid-cols-3 gap-3">{[["Работа",metrics.workMinutes],["Ожидание",metrics.waitMinutes],["Цикл",metrics.cycleMinutes]].map(([label,value])=><div key={label} className="rounded-lg bg-[#080d18] p-3 text-sm"><p className="text-slate-400">{label}</p><p className="mt-2 text-xl font-bold">{fmt(Number(value))} мин</p></div>)}</div>
      </section>
      <aside className="space-y-5">
        {draft.role==="owner" && <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-5">
          <h2 className="font-bold">Роли участников</h2>
          <p className="mt-2 text-xs text-slate-400">Добавление и отзыв доступа — в <Link href="/team" className="text-cyan-300 underline">Командная работа</Link>. Здесь владелец меняет роли уже добавленных коллег.</p>
          <div className="mt-4 space-y-3">{members.map(a=><div key={a.member_id} className="rounded-lg border border-white/10 p-3"><p className="break-all text-xs text-slate-400">{a.member_id}</p><select className={`${input} mt-2`} disabled={busy} value={a.access_role} onChange={e=>void updateRole(a.member_id,e.target.value as "viewer"|"editor")}>
            <option value="viewer">viewer · просмотр</option><option value="editor">editor · редактирование</option>
          </select></div>)}{!members.length && <p className="text-xs text-slate-500">Участники ещё не приглашены.</p>}</div>
        </section>}
        <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-5">
          <h2 className="font-bold">История версий</h2>
          <p className="mt-1 text-xs text-slate-400">Новые изменения, внесённые через v1.3</p>
          <div className="mt-4 space-y-3">{history.map(h=><div key={h.revision} className="rounded-lg bg-[#080d18] p-3 text-xs"><p className="font-semibold text-cyan-300">v{h.revision}</p><p className="mt-1 text-slate-400">{new Date(h.changed_at).toLocaleString("ru-RU")}</p><p className="mt-1 break-all text-slate-500">UID {h.actor_id.slice(0,8)}…</p></div>)}{!history.length&&<p className="text-xs text-slate-500">Сохранений через v1.3 пока нет.</p>}</div>
        </section>
        <p className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-xs leading-5 text-amber-200">Проверка конфликта действует для сохранений через этот редактор v1.3. Старый /cloud-processes не использует версии: не редактируйте одну операцию в обоих редакторах одновременно. CSV-журналы не передаются участникам.</p>
      </aside>
    </div>}
  </CloudShell>;
}
