"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { BusinessProcess } from "@/types/process";
import { CloudShell } from "@/components/cloud-shell";
import { createClient } from "@/lib/supabase/client";
import { listCloudProcesses } from "@/lib/cloud-editor";
import { calculateProcessMetrics } from "@/lib/process-metrics";
import {
  addShare, addTeamComment, getMyUid, listOutgoingShares,
  listSharedWithMe, listTeamComments, revokeShare,
  type SharedProcess, type TeamAccess, type TeamComment,
} from "@/lib/team-collaboration";

const btn = "rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40";
const input = "w-full rounded-lg border border-white/15 bg-[#080d18] px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400";
const number = (value: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value);

type Focus = { ownerId: string; processId: string };

export default function TeamPage() {
  const client = useMemo(() => createClient(), []);
  const [uid, setUid] = useState("");
  const [owned, setOwned] = useState<BusinessProcess[]>([]);
  const [shared, setShared] = useState<SharedProcess[]>([]);
  const [accesses, setAccesses] = useState<TeamAccess[]>([]);
  const [focused, setFocused] = useState<Focus | null>(null);
  const [memberUid, setMemberUid] = useState("");
  const [comments, setComments] = useState<TeamComment[]>([]);
  const [commentText, setCommentText] = useState("");
  const [probeOwner, setProbeOwner] = useState("");
  const [probeProcess, setProbeProcess] = useState("");
  const [probeResult, setProbeResult] = useState("");
  const [notice, setNotice] = useState("Чтение данных PostgreSQL...");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(true);

  const reload = useCallback(async () => {
    setBusy(true); setError(false);
    try {
      const userId = await getMyUid(client);
      const [ownRows, accessRows, incomingRows] = await Promise.all([
        listCloudProcesses(client), listOutgoingShares(client), listSharedWithMe(client),
      ]);
      setUid(userId);
      setOwned(ownRows); setAccesses(accessRows); setShared(incomingRows);
      setFocused(previous => {
        if (previous && (previous.ownerId === userId
          ? ownRows.some(p => p.id === previous.processId)
          : incomingRows.some(s => s.ownerId === previous.ownerId && s.process.id === previous.processId))) {
          return previous;
        }
        return ownRows.length ? { ownerId: userId, processId: ownRows[0].id }
          : incomingRows.length ? { ownerId: incomingRows[0].ownerId, processId: incomingRows[0].process.id }
          : null;
      });
      setNotice(`Мои процессы: ${ownRows.length}. Получено от коллег: ${incomingRows.length}.`);
    } catch (e) {
      setError(true);
      setNotice(e instanceof Error ? e.message : "Ошибка подключения. Войдите через /login.");
    } finally { setBusy(false); }
  }, [client]);

  useEffect(() => { void reload(); }, [reload]);

  useEffect(() => {
    let live = true;
    setComments([]);
    if (!focused || !uid) return;
    void listTeamComments(client, focused.ownerId, focused.processId)
      .then(rows => { if (live) setComments(rows); })
      .catch(e => { if (live) { setError(true); setNotice(e instanceof Error ? e.message : "Ошибка чтения комментариев."); } });
    return () => { live = false; };
  }, [client, focused, uid]);

  const ownFocus = Boolean(focused && focused.ownerId === uid);
  const current = ownFocus ? owned.find(p => p.id === focused?.processId) ?? null
    : shared.find(s => s.ownerId === focused?.ownerId && s.process.id === focused?.processId)?.process ?? null;
  const metrics = calculateProcessMetrics(current?.steps ?? []);
  const processShares = accesses.filter(a => a.process_id === focused?.processId && a.owner_id === uid);

  async function perform(fn: () => Promise<void>, success: string) {
    if (busy) return;
    setBusy(true); setError(false);
    try { await fn(); setNotice(success); await reload(); }
    catch (e) { setError(true); setNotice(e instanceof Error ? e.message : "Неизвестная ошибка."); }
    finally { setBusy(false); }
  }

  async function probeAccess() {
    if (!probeOwner.trim() || !probeProcess.trim()) return;
    setBusy(true); setProbeResult("");
    try {
      const { data, error } = await client.from("processes")
        .select("id,name").eq("owner_id", probeOwner.trim())
        .eq("id", probeProcess.trim()).maybeSingle();
      if (error) throw error;
      setProbeResult(data
        ? `ДОСТУП РАЗРЕШЁН: ${data.name}`
        : "ДОСТУП НЕ ПРЕДОСТАВЛЕН: PostgreSQL не вернул процесс для этого аккаунта.");
    } catch (e) { setProbeResult(e instanceof Error ? e.message : "Ошибка проверки доступа."); }
    finally { setBusy(false); }
  }

  async function share() {
    if (!focused || !ownFocus) return;
    await perform(async () => {
      await addShare(client, focused.processId, memberUid);
      setMemberUid("");
    }, "Доступ предоставлен (только чтение и комментарии).");
  }

  async function revoke(memberId: string) {
    if (!focused || !ownFocus || !window.confirm("Отозвать доступ коллеги к процессу?")) return;
    await perform(() => revokeShare(client, focused.processId, memberId), "Доступ отозван.");
  }

  async function sendComment() {
    if (!focused || !commentText.trim()) return;
    const text = commentText;
    setBusy(true); setError(false);
    try {
      await addTeamComment(client, focused.ownerId, focused.processId, text);
      setComments(await listTeamComments(client, focused.ownerId, focused.processId));
      setCommentText(""); setNotice("Комментарий опубликован в PostgreSQL.");
    } catch (e) { setError(true); setNotice(e instanceof Error ? e.message : "Комментарий не сохранён."); }
    finally { setBusy(false); }
  }

  return <CloudShell active="team" eyebrow="Friction X-Ray · Team Workspace v1.2"
    title="Командная работа" description="Безопасный просмотр процессов и обратная связь участников через PostgreSQL"
    actions={<button className={btn} disabled={busy} onClick={() => void reload()}>↻ Обновить из базы</button>}>
    <div className="mt-6 rounded-2xl border border-cyan-400/20 bg-cyan-400/5 p-5">
      <p className="text-sm font-semibold text-cyan-200">Ваш идентификатор Supabase Auth (UID)</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <code className="break-all text-sm text-white">{uid || "Войдите в систему для получения UID"}</code>
        <button className={btn} disabled={!uid} onClick={() => void navigator.clipboard.writeText(uid)}>Копировать UID</button>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-400">Отправьте UID владельцу процесса через ваш обычный канал связи. UID не является паролем и не предоставляет доступ без разрешения владельца. Не передавайте пароль аккаунта.</p>
    </div>
    <p role="status" className={`mt-5 rounded-xl border px-4 py-3 text-sm ${error ? "border-rose-500/40 text-rose-200" : "border-white/10 text-slate-300"}`}>{notice}</p>
    {!uid && !busy ? <Link className="mt-5 inline-block rounded-lg bg-cyan-400 px-5 py-3 text-slate-950" href="/login">Войти</Link> : null}

    {uid && <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
      <h2 className="font-semibold">Проверка доступа напрямую через PostgreSQL (RLS)</h2>
      <p className="mt-2 text-xs text-slate-400">На втором аккаунте введите UID владельца и ID процесса. До выдачи доступа ответ должен быть «НЕ ПРЕДОСТАВЛЕН», после выдачи — «РАЗРЕШЁН». Это проверка чтения, не изменения.</p>
      <div className="mt-3 grid gap-2 md:grid-cols-[1fr_1fr_auto]">
        <input className={input} value={probeOwner} onChange={e=>setProbeOwner(e.target.value)} placeholder="UID владельца"/>
        <input className={input} value={probeProcess} onChange={e=>setProbeProcess(e.target.value)} placeholder="ID процесса"/>
        <button className={btn} disabled={busy||!probeOwner.trim()||!probeProcess.trim()} onClick={()=>void probeAccess()}>Проверить доступ</button>
      </div>
      {probeResult && <p role="status" className="mt-3 text-sm text-cyan-200">{probeResult}</p>}
    </section>}
    <div className="mt-5 grid gap-5 lg:grid-cols-[300px_1fr]">
      <aside className="space-y-5">
        <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-5">
          <h2 className="font-semibold">Мои процессы ({owned.length})</h2>
          <p className="mt-1 text-xs text-slate-400">Только владелец выдаёт доступ.</p>
          <div className="mt-4 space-y-2">
            {owned.map(p => <button key={p.id} disabled={busy} onClick={() => setFocused({ ownerId: uid, processId: p.id })}
              className={`w-full rounded-xl border p-3 text-left text-sm ${ownFocus && focused?.processId === p.id ? "border-cyan-400/50 bg-cyan-400/10" : "border-white/10 bg-[#080d18]"}`}>{p.name}</button>)}
            {!owned.length && <p className="text-xs text-slate-500">Пока нет личных процессов.</p>}
          </div>
        </section>
        <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-5">
          <h2 className="font-semibold">Доступ от коллег ({shared.length})</h2>
          <div className="mt-4 space-y-2">
            {shared.map(({ownerId,process}) => <button key={`${ownerId}:${process.id}`} disabled={busy}
              onClick={() => setFocused({ ownerId, processId: process.id })}
              className={`w-full rounded-xl border p-3 text-left text-sm ${focused?.ownerId === ownerId && focused?.processId === process.id ? "border-cyan-400/50 bg-cyan-400/10" : "border-white/10 bg-[#080d18]"}`}>{process.name}<span className="mt-1 block text-xs text-slate-400">Чтение и комментарии</span></button>)}
            {!shared.length && <p className="text-xs text-slate-500">Коллеги пока не предоставили доступ.</p>}
          </div>
        </section>
      </aside>
      <div className="space-y-5">
        <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
          {!current ? <p className="text-slate-400">Выберите доступный процесс.</p> : <>
            <div className="flex flex-wrap justify-between gap-3"><div><h2 className="text-xl font-bold">{current.name}</h2><p className="mt-1 text-xs text-slate-400">{ownFocus ? "Вы владелец" : "Вам предоставлен доступ · только чтение"}</p></div>
              {ownFocus && <Link href="/cloud-processes" className={btn}>Редактировать в конструкторе</Link>}</div>
            <p className="mt-3 break-all text-xs text-slate-500">ID процесса: <code>{current.id}</code></p>
            <div className="mt-5 grid grid-cols-3 gap-3">
              {[{label:"Работа",v:metrics.workMinutes},{label:"Ожидание",v:metrics.waitMinutes},{label:"Цикл",v:metrics.cycleMinutes}].map(m => <div key={m.label} className="rounded-lg bg-[#080d18] p-3"><p className="text-xs text-slate-400">{m.label}</p><p className="mt-2 text-xl font-bold">{number(m.v)} мин</p></div>)}
            </div>
            <div className="mt-5 space-y-2">{current.steps.map((s,i) => <div key={s.id} className="flex flex-wrap justify-between gap-2 border-b border-white/10 py-2 text-sm"><span>{i+1}. {s.name}</span><span className="text-slate-400">Работа {number(s.workMinutes)} · Ожидание {number(s.waitMinutes)} мин</span></div>)}</div>
            <p className="mt-4 text-xs text-amber-200">Участнику доступен только процесс и его этапы. CSV-журналы не предоставляются в v1.2.</p>
          </>}
        </section>
        {ownFocus && current && <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
          <h2 className="text-lg font-bold">Предоставить доступ коллеге</h2>
          <p className="mt-2 text-sm text-slate-400">Владелец вводит UID уже зарегистрированного участника. Разрешения: просмотр этапов и комментарии, не изменение процесса.</p>
          <div className="mt-4 flex flex-wrap gap-2"><input className={`${input} min-w-0 flex-1`} placeholder="UID коллеги (UUID)" value={memberUid} onChange={e=>setMemberUid(e.target.value)}/>
            <button className="rounded-lg bg-cyan-400 px-4 py-2 font-bold text-slate-950 disabled:opacity-40" disabled={busy||!memberUid.trim()} onClick={() => void share()}>Выдать доступ</button></div>
          <div className="mt-4 space-y-2">{processShares.map(a => <div key={a.member_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#080d18] p-3 text-xs"><code className="break-all">{a.member_id}</code><button className="rounded-lg border border-rose-500/30 px-3 py-2 text-rose-300" disabled={busy} onClick={()=>void revoke(a.member_id)}>Отозвать</button></div>)}</div>
          {!processShares.length && <p className="mt-3 text-xs text-slate-500">Этим процессом ещё не делились.</p>}
        </section>}
        {current && <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
          <h2 className="text-lg font-bold">Обсуждение процесса ({comments.length})</h2>
          <p className="mt-1 text-xs text-slate-400">Комментарии сохраняются в PostgreSQL. Доступны владельцу и приглашённым участникам.</p>
          <textarea className={`${input} mt-4 min-h-24`} value={commentText} maxLength={1000} onChange={e=>setCommentText(e.target.value)} placeholder="Предложение по оптимизации этапа..."/>
          <button className="mt-3 rounded-lg bg-cyan-400 px-5 py-2.5 font-semibold text-slate-950 disabled:opacity-40" disabled={busy||!commentText.trim()} onClick={()=>void sendComment()}>Отправить комментарий</button>
          <div className="mt-5 space-y-3">{comments.map(c=><article key={c.id} className="rounded-lg bg-[#080d18] p-3 text-sm"><p className="break-words text-slate-200">{c.body}</p><p className="mt-2 text-xs text-slate-500">{c.author_id === uid ? "Вы" : `UID ${c.author_id.slice(0,8)}…`} · {new Date(c.created_at).toLocaleString("ru-RU")}</p></article>)}
            {!comments.length && <p className="text-sm text-slate-500">Комментариев пока нет.</p>}
          </div>
        </section>}
      </div>
    </div>
    <p className="mt-6 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm leading-6 text-amber-100">Учебная версия v1.2: совместное обсуждение работает, но полноценное совместное редактирование, проверка RLS от имени второго аккаунта и серверная защита маршрутов требуют отдельного тестирования перед публичным развёртыванием.</p>
  </CloudShell>;
}
