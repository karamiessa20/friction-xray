"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

type CloudStep = {
  id: string;
  process_id: string;
  name: string;
  position: number;
  work_minutes: number;
  wait_minutes: number;
};

type CloudProcess = {
  id: string;
  name: string;
  steps: CloudStep[];
};

const PREFIX = "fx-cloud-test-";

export default function CloudTestPage() {
  const supabase = useMemo(() => createClient(), []);
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("Проверяем соединение...");
  const [records, setRecords] = useState<CloudProcess[]>([]);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) {
        setSignedIn(false);
        setRecords([]);
        setMessage("Сначала войдите в систему на странице /login.");
        return;
      }
      setSignedIn(true);
      const { data: processes, error: processesError } = await supabase
        .from("processes")
        .select("id,name")
        .like("id", `${PREFIX}%`)
        .order("created_at", { ascending: false })
        .limit(20);
      if (processesError) throw processesError;

      const ids = (processes ?? []).map((process) => process.id);
      let steps: CloudStep[] = [];
      if (ids.length > 0) {
        const { data: loadedSteps, error: stepsError } = await supabase
          .from("process_steps")
          .select("id,process_id,name,position,work_minutes,wait_minutes")
          .in("process_id", ids)
          .order("position", { ascending: true });
        if (stepsError) throw stepsError;
        steps = (loadedSteps ?? []) as CloudStep[];
      }
      setRecords(
        (processes ?? []).map((process) => ({
          id: process.id,
          name: process.name,
          steps: steps.filter((step) => step.process_id === process.id),
        })),
      );
      setMessage("Данные загружены напрямую из PostgreSQL.");
    } catch (error) {
      setMessage(
        error instanceof Error ? `Ошибка: ${error.message}` : "Не удалось прочитать данные.",
      );
    } finally {
      setBusy(false);
    }
  }, [supabase]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function createTestProcess() {
    setBusy(true);
    const id = `${PREFIX}${crypto.randomUUID()}`;
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("Сначала войдите на странице /login.");

      const { error: processError } = await supabase.from("processes").insert({
        id,
        name: "Тест облачного хранения",
        description: "Тестовая запись. Не удаляет локальные процессы.",
        is_demo: true,
      });
      if (processError) throw processError;

      const { error: stepsError } = await supabase.from("process_steps").insert([
        {
          process_id: id,
          id: "step-a",
          position: 0,
          name: "Получение заявки",
          work_minutes: 5,
          wait_minutes: 2,
        },
        {
          process_id: id,
          id: "step-b",
          position: 1,
          name: "Проверка заявки",
          work_minutes: 10,
          wait_minutes: 15,
        },
      ]);
      if (stepsError) {
        // Remove the newly-created test parent if the child insert fails.
        await supabase.from("processes").delete().eq("id", id);
        throw stepsError;
      }

      await refresh();
      setMessage("Успех: процесс и два этапа сохранены в PostgreSQL. Обновите страницу (F5) для проверки.");
    } catch (error) {
      setMessage(
        error instanceof Error ? `Ошибка сохранения: ${error.message}` : "Сохранение не удалось.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function removeTestProcess(id: string) {
    if (!id.startsWith(PREFIX)) return;
    if (!window.confirm("Удалить только этот тестовый процесс из облака?")) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("processes").delete().eq("id", id);
      if (error) throw error;
      await refresh();
      setMessage("Тестовый процесс удалён. Локальные данные не изменены.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось удалить запись.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#080d18] px-5 py-10 text-white">
      <div className="mx-auto max-w-4xl">
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-cyan-400">
              Friction X-Ray / Cloud Test v0.6
            </p>
            <h1 className="mt-3 text-3xl font-bold">Проверка облачного хранения</h1>
            <p className="mt-3 text-sm text-slate-400">
              Тест записи и чтения процессов в Supabase PostgreSQL.
            </p>
          </div>
          <Link href="/login" className="rounded-xl border border-white/15 px-4 py-3 text-sm hover:bg-white/10">
            Открыть вход
          </Link>
        </div>

        <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
          <p className="mb-5 rounded-lg bg-[#080d18] p-4 text-sm text-cyan-200" role="status">
            {message}
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={createTestProcess}
              disabled={busy || !signedIn}
              className="rounded-xl bg-cyan-400 px-5 py-3 font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Создать тестовый процесс в облаке
            </button>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={busy}
              className="rounded-xl border border-white/20 px-5 py-3 font-semibold disabled:opacity-40"
            >
              Обновить из PostgreSQL
            </button>
          </div>
          <p className="mt-4 text-xs text-slate-400">
            Данные на странице /processes остаются в браузере и не изменяются этим тестом.
          </p>
        </section>

        <section className="mt-6 space-y-4">
          <h2 className="text-xl font-bold">Сохранённые тестовые процессы ({records.length})</h2>
          {records.length === 0 && (
            <p className="rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">
              Пока нет тестовых процессов в облаке.
            </p>
          )}
          {records.map((process) => {
            const work = process.steps.reduce((sum, step) => sum + Number(step.work_minutes), 0);
            const wait = process.steps.reduce((sum, step) => sum + Number(step.wait_minutes), 0);
            return (
              <article key={process.id} className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">{process.name}</h3>
                    <p className="mt-1 break-all text-xs text-slate-500">{process.id}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeTestProcess(process.id)}
                    disabled={busy}
                    className="rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-300 disabled:opacity-40"
                  >
                    Удалить тест
                  </button>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-3 text-center text-sm">
                  <div className="rounded-lg bg-[#080d18] p-3">Работа: {work} мин</div>
                  <div className="rounded-lg bg-[#080d18] p-3">Ожидание: {wait} мин</div>
                  <div className="rounded-lg bg-[#080d18] p-3">Цикл: {work + wait} мин</div>
                </div>
                <ul className="mt-4 space-y-2 text-sm text-slate-300">
                  {process.steps.map((step) => (
                    <li key={step.id} className="flex flex-wrap justify-between gap-2 border-b border-white/10 pb-2">
                      <span>{step.name}</span>
                      <span>{Number(step.work_minutes)} + {Number(step.wait_minutes)} мин</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </section>
      </div>
    </main>
  );
}
