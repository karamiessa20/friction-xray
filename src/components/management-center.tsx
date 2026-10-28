"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CloudShell } from "@/components/cloud-shell";
import { createClient } from "@/lib/supabase/client";
import { getEditTargets, listMembers, type EditTarget, type AccessRow, type EditRole } from "@/lib/team-editor";

const roleLabels: Record<EditRole, string> = {
  owner: "Владелец",
  editor: "Редактор",
  viewer: "Наблюдатель",
};

const keyOf = (target: EditTarget) => `${target.ownerId}:${target.processId}`;
const card = "rounded-2xl border border-white/10 bg-[#111b2d] p-5";

export default function ManagementCenter() {
  const client = useMemo(() => createClient(), []);
  const [targets, setTargets] = useState<EditTarget[]>([]);
  const [selected, setSelected] = useState("");
  const [members, setMembers] = useState<AccessRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [error, setError] = useState("");
  const [membersError, setMembersError] = useState("");

  const owned = useMemo(() => targets.filter(row => row.role === "owner"), [targets]);
  const shared = useMemo(() => targets.filter(row => row.role !== "owner"), [targets]);
  const selectedOwned = owned.find(row => keyOf(row) === selected) ?? null;

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      // getEditTargets verifies the Supabase user and reads existing RLS-protected tables.
      const next = await getEditTargets(client);
      setTargets(next);
      const nextOwned = next.filter(row => row.role === "owner");
      setSelected(prev => nextOwned.some(row => keyOf(row) === prev)
        ? prev : (nextOwned[0] ? keyOf(nextOwned[0]) : ""));
    } catch (cause) {
      setTargets([]);
      setSelected("");
      setMembers([]);
      setError(cause instanceof Error ? cause.message : "Ошибка чтения доступа.");
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    let live = true;
    if (!selectedOwned) {
      setMembers([]);
      setMembersError("");
      setLoadingMembers(false);
      return;
    }
    setLoadingMembers(true);
    setMembers([]);
    setMembersError("");
    void listMembers(client, selectedOwned)
      .then(rows => { if (live) setMembers(rows); })
      .catch(cause => {
        if (live) setMembersError(cause instanceof Error ? cause.message : "Не удалось загрузить участников.");
      })
      .finally(() => { if (live) setLoadingMembers(false); });
    return () => { live = false; };
  }, [client, selectedOwned]);

  const editors = shared.filter(row => row.role === "editor").length;
  const viewers = shared.filter(row => row.role === "viewer").length;

  return <CloudShell
    active="management"
    eyebrow="FRICTION X-RAY · ДОСТУП И КОМАНДА"
    title="Управление процессами"
    description="Разделение рабочих задач и управления доступом. Роли назначаются для каждого процесса отдельно — это не глобальная админ-панель SaaS."
    actions={<button type="button" onClick={() => void refresh()} disabled={loading}
      className="rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold hover:bg-white/10 disabled:opacity-50">
      {loading ? "Загрузка..." : "↻ Обновить доступы"}
    </button>}
  >
    <section className="mt-6 rounded-2xl border border-cyan-400/20 bg-cyan-400/5 p-5 sm:p-6">
      <p className="text-xs font-bold uppercase tracking-[.16em] text-cyan-300">ПРАВА ДОСТУПА · ПО ПРОЦЕССАМ</p>
      <h2 className="mt-3 text-xl font-bold">Кто может управлять процессом?</h2>
      <p className="mt-2 text-sm leading-7 text-slate-300">
        Владелец приглашает участников и назначает роли. Редактор может изменять разрешённый процесс.
        Наблюдатель просматривает данные и участвует в обсуждении, но не редактирует процесс.
        Все изменения прав и данных дополнительно контролируются PostgreSQL RLS и серверными функциями.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href="/workspace" className="rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-white/10">← Моя рабочая область</Link>
        <Link href="/team" className="rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-white/10">Командное обсуждение ↗</Link>
      </div>
    </section>

    {error && <p role="alert" className="mt-5 rounded-xl border border-rose-400/30 bg-rose-400/10 p-4 text-sm text-rose-200">{error}</p>}
    <div className="mt-5 grid gap-3 sm:grid-cols-3" role="status" aria-live="polite">
      <div className={card}><p className="text-sm text-slate-400">Мои процессы · владелец</p><p className="mt-3 text-3xl font-bold">{loading ? "…" : owned.length}</p></div>
      <div className={card}><p className="text-sm text-slate-400">Доступ как редактор</p><p className="mt-3 text-3xl font-bold">{loading ? "…" : editors}</p></div>
      <div className={card}><p className="text-sm text-slate-400">Доступ как наблюдатель</p><p className="mt-3 text-3xl font-bold">{loading ? "…" : viewers}</p></div>
    </div>

    <div className="mt-8 grid gap-5 xl:grid-cols-[1.1fr_.9fr]">
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold">Процессы в моей собственности</h2>
          <span className="text-xs text-slate-400">Управление доступом — только владелец</span>
        </div>
        {!loading && !error && owned.length === 0 && <p className="mt-5 rounded-xl border border-dashed border-white/20 p-4 text-sm text-slate-400">
          Нет собственных процессов. Вы можете работать с приглашёнными процессами в пределах своей роли.
        </p>}
        {owned.length > 0 && <>
          <label htmlFor="fx-management-process" className="mt-5 block text-sm font-semibold text-slate-200">Выберите процесс</label>
          <select id="fx-management-process" value={selected} onChange={event => setSelected(event.target.value)}
            className="mt-2 w-full min-w-0 rounded-xl border border-white/20 bg-[#080d18] px-3 py-3 text-sm text-white">
            {owned.map(row => <option key={keyOf(row)} value={keyOf(row)}>{row.name}</option>)}
          </select>
          <div className="mt-5 rounded-xl bg-[#080d18] p-4">
            <h3 className="font-semibold text-cyan-200">Участники выбранного процесса</h3>
            {loadingMembers && <p className="mt-3 text-sm text-slate-400">Загружаем участников...</p>}
            {membersError && <p role="alert" className="mt-3 text-sm text-rose-300">{membersError}</p>}
            {!loadingMembers && !membersError && members.length === 0 && <p className="mt-3 text-sm text-slate-400">Пока нет приглашённых участников.</p>}
            {!loadingMembers && !membersError && members.length > 0 && <ul className="mt-3 space-y-2">
              {members.map(row => <li key={row.member_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 p-3 text-sm">
                <span className="font-mono text-xs text-slate-300">UID {row.member_id.slice(0, 8)}…</span>
                <span className="rounded-lg border border-cyan-400/30 px-2.5 py-1 text-xs text-cyan-200">{roleLabels[row.access_role]}</span>
              </li>)}
            </ul>}
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/team" className="rounded-xl bg-cyan-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-cyan-300">Пригласить / отозвать ↗</Link>
            <Link href="/team-editor" className="rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold hover:bg-white/10">Изменить роли ↗</Link>
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-500">Действия выполняются в проверенных модулях «Командная работа» и «Редактор команды»; этот центр ничего не записывает в базу.</p>
        </>}
      </section>
      <section className={card}>
        <h2 className="text-xl font-bold">Процессы, к которым меня пригласили</h2>
        {loading && <p className="mt-4 text-sm text-slate-400">Загрузка...</p>}
        {!loading && !error && shared.length === 0 && <p className="mt-4 text-sm text-slate-400">Нет процессов с приглашённым доступом.</p>}
        {shared.length > 0 && <ul className="mt-5 space-y-3">{shared.map(row => <li key={keyOf(row)} className="rounded-xl border border-white/10 bg-[#080d18] p-4">
          <div className="flex items-center justify-between gap-3"><span className="break-words font-semibold">{row.name}</span><span className="shrink-0 text-xs text-cyan-300">{roleLabels[row.role]}</span></div>
          <p className="mt-2 text-xs text-slate-400">Права определяются владельцем этого конкретного процесса.</p>
        </li>)}</ul>}
        <Link href="/team-editor" className="mt-5 inline-block rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold hover:bg-white/10">Перейти к доступному процессу ↗</Link>
      </section>
    </div>

    <section className="my-8 rounded-2xl border border-amber-300/20 bg-amber-400/5 p-5 text-sm leading-7 text-amber-100">
      <h2 className="font-bold">Граница учебной версии</h2>
      <p className="mt-2">Здесь нет глобальной роли администратора организации, регистрации отдельных компаний или самостоятельной панели управления тарифами SaaS. Эти возможности потребуют отдельной модели организаций и аудита разграничения данных.</p>
    </section>
  </CloudShell>;
}
