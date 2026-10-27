"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { copyProcessToCloud, validateLocalProcess } from "@/lib/cloud-processes";
import { readProcessStorage, type StorageReadResult } from "@/lib/process-storage";
import type { BusinessProcess } from "@/types/process";

type CloudItem = { id: string; name: string };

type LocalStatus = StorageReadResult["status"] | "loading";

export default function CloudSyncPage() {
  const supabase = useMemo(() => createClient(), []);
  const [localStatus, setLocalStatus] = useState<LocalStatus>("loading");
  const [localProcesses, setLocalProcesses] = useState<BusinessProcess[]>([]);
  const [cloudProcesses, setCloudProcesses] = useState<CloudItem[]>([]);
  const [signedIn, setSignedIn] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("Проверяем локальное и облачное хранилище...");

  const loadLocal = useCallback(() => {
    const stored = readProcessStorage();
    setLocalStatus(stored.status);
    setLocalProcesses(stored.status === "ok" ? stored.data.processes : []);
    return stored;
  }, []);

  const loadCloud = useCallback(async () => {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (!auth.user) {
      setSignedIn(false);
      setCloudProcesses([]);
      return false;
    }
    setSignedIn(true);
    const { data, error } = await supabase.from("processes")
      .select("id,name")
      .order("created_at", { ascending: false })
      .limit(1000);
    if (error) throw error;
    setCloudProcesses((data ?? []) as CloudItem[]);
    return true;
  }, [supabase]);

  const refresh = useCallback(async () => {
    setLoading(true);
    loadLocal();
    try {
      const authenticated = await loadCloud();
      setNotice(authenticated
        ? "Данные обновлены. Перенос выполняется только по вашей команде."
        : "Сначала войдите через /login. Локальные данные не изменены.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось загрузить облачные данные.");
    } finally {
      setLoading(false);
    }
  }, [loadCloud, loadLocal]);

  useEffect(() => { void refresh(); }, [refresh]);

  const cloudIds = useMemo(() => new Set(cloudProcesses.map((p) => p.id)), [cloudProcesses]);
  const canBackup = localStatus === "ok" && localProcesses.length > 0;

  function downloadBackup() {
    const saved = readProcessStorage();
    if (saved.status !== "ok") { setNotice("Не удалось прочитать локальную копию."); return; }
    const payload = JSON.stringify({
      format: "friction-xray-process-builder-backup",
      exportedAt: new Date().toISOString(),
      storageKey: "friction-xray-process-builder-v1",
      data: saved.data,
    }, null, 2);
    const blob = new Blob([payload], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `friction-xray-local-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice("Резервная копия скачана. Сохраните её в надёжном месте.");
  }

  async function upload(process: BusinessProcess) {
    if (busyId || loading || !signedIn) return;
    if (!window.confirm(`Скопировать процесс «${process.name}» в PostgreSQL? Локальная версия останется без изменений.`)) return;
    setBusyId(process.id);
    setNotice(`Копирование: ${process.name}...`);
    try {
      const result = await copyProcessToCloud(supabase, process);
      if (result.status === "exists") {
        setNotice(`Пропущено: процесс с таким ID уже существует в облаке. Никакие данные не перезаписаны.`);
      } else {
        setNotice(`Успешно: «${process.name}» и ${result.stepCount} этапов проверены в PostgreSQL.`);
      }
      await loadCloud();
    } catch (error) {
      setNotice(error instanceof Error ? `Ошибка: ${error.message}` : "Ошибка копирования.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="min-h-screen bg-[#080d18] px-5 py-10 text-slate-100">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-5 border-b border-white/10 pb-6">
          <div>
            <Link href="/" className="text-xs font-bold tracking-widest text-cyan-300">FX / FRICTION X-RAY</Link>
            <h1 className="mt-3 text-3xl font-bold">Перенос процессов в облако</h1>
            <p className="mt-3 text-sm text-slate-400">v0.7 · Безопасная копия из браузера в Supabase PostgreSQL</p>
          </div>
          <nav className="flex flex-wrap gap-2 text-sm">
            <Link href="/processes" className="rounded-xl border border-white/20 px-4 py-2 hover:bg-white/10">Конструктор ↗</Link>
            <Link href="/login" className="rounded-xl border border-white/20 px-4 py-2 hover:bg-white/10">Вход ↗</Link>
          </nav>
        </header>

        <section className="rounded-2xl border border-cyan-400/20 bg-cyan-400/5 p-5 text-sm leading-6 text-slate-300">
          <h2 className="font-bold text-cyan-200">Как работает этот шаг</h2>
          <p className="mt-2">Копируем только названия процессов, описания и этапы с длительностями. Данные CSV, настройки отчётов и выбранный процесс пока остаются в браузере. Существующие облачные записи НЕ перезаписываются и НЕ удаляются.</p>
          <p className="mt-2 text-amber-300">Важно: после переноса новые изменения в /processes пока сохраняются только локально. Полную синхронизацию добавим отдельно.</p>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-5 md:p-6">
          <div className="flex flex-wrap justify-between gap-3">
            <div className="space-y-1 text-sm">
              <p>Вход: <b className={signedIn ? "text-emerald-300" : "text-amber-300"}>{loading ? "Проверяем..." : signedIn ? "Выполнен" : "Требуется вход"}</b></p>
              <p>Локальные процессы: <b>{localProcesses.length}</b></p>
              <p>Облачные процессы: <b>{cloudProcesses.length}</b> <span className="text-slate-500">(первые 1000)</span></p>
            </div>
            <div className="flex flex-wrap items-start gap-2">
              <button onClick={downloadBackup} disabled={!canBackup || loading} className="rounded-xl border border-cyan-400/40 px-4 py-3 text-sm font-semibold text-cyan-200 disabled:opacity-40">Скачать резервную копию JSON</button>
              <button onClick={() => void refresh()} disabled={loading || busyId !== null} className="rounded-xl bg-cyan-400 px-4 py-3 text-sm font-bold text-slate-950 disabled:opacity-40">Обновить списки</button>
            </div>
          </div>
          <p role="status" className="mt-5 break-words rounded-lg border border-white/10 bg-[#080d18] p-4 text-sm text-slate-200">{notice}</p>
          {localStatus === "invalid" && <p className="mt-3 text-rose-300">Локальные данные повреждены или имеют неизвестный формат. Перенос не разрешён; ничего не удалено.</p>}
          {localStatus === "missing" && <p className="mt-3 text-amber-300">В этом браузере пока нет сохранённых процессов. Откройте /processes.</p>}
          {!signedIn && !loading && <p className="mt-3 text-amber-300">Авторизуйтесь через /login, затем нажмите «Обновить списки».</p>}
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-5 md:p-6">
          <h2 className="text-xl font-bold">Локальные процессы</h2>
          <div className="mt-5 space-y-3">
            {localProcesses.map((process) => {
              const inCloud = cloudIds.has(process.id);
              const problem = validateLocalProcess(process);
              return (
                <article key={process.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#080d18] p-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="break-words font-semibold">{process.name || "Без названия"} {process.isDemo ? <span className="text-xs text-amber-300"> · ДЕМО</span> : null}</h3>
                    <p className="mt-1 text-xs text-slate-400">{process.steps.length} этапов · {process.steps.reduce((a, b) => a + b.workMinutes + b.waitMinutes, 0).toLocaleString("ru-RU")} мин</p>
                    {inCloud && <p className="mt-1 text-xs text-emerald-300">Этот ID уже есть в облаке — повторная копия запрещена</p>}
                    {problem && <p className="mt-1 text-xs text-rose-300">{problem}</p>}
                  </div>
                  <button
                    type="button"
                    disabled={!signedIn || loading || !!problem || inCloud || busyId !== null}
                    onClick={() => void upload(process)}
                    className="rounded-xl bg-cyan-400 px-4 py-3 text-sm font-bold text-slate-950 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-300"
                  >
                    {busyId === process.id ? "Копируем..." : inCloud ? "Уже в облаке" : "Скопировать в облако"}
                  </button>
                </article>
              );
            })}
            {localStatus === "ok" && localProcesses.length === 0 && <p className="text-sm text-slate-400">Список пуст.</p>}
          </div>
        </section>
        <footer className="text-center text-xs text-slate-500">Запись ограничена RLS текущим пользователем. Локальные записи остаются без изменений.</footer>
      </div>
    </main>
  );
}
