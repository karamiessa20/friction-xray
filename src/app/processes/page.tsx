"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { calculateProcessMetrics } from "@/lib/process-metrics";
import type { BusinessProcess, ProcessStep } from "@/types/process";

const STORAGE_KEY = "friction-xray-process-builder-v1";

const DEMO_PROCESS: BusinessProcess = {
  id: "demo-student-request",
  name: "Обработка студенческой заявки",
  description: "Пример последовательного процесса для учебной демонстрации",
  isDemo: true,
  createdAt: "2026-10-26T00:00:00.000Z",
  steps: [
    { id: "demo-a", name: "Получение заявки", workMinutes: 8, waitMinutes: 2 },
    { id: "demo-b", name: "Проверка документов", workMinutes: 12, waitMinutes: 15 },
    { id: "demo-c", name: "Согласование", workMinutes: 5, waitMinutes: 65 },
    { id: "demo-d", name: "Подтверждение", workMinutes: 10, waitMinutes: 3 },
  ],
};

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function safeMinutes(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(100000, Math.max(0, n)) : 0;
}

function validProcess(value: unknown): value is BusinessProcess {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<BusinessProcess>;
  return (
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    typeof item.description === "string" &&
    typeof item.isDemo === "boolean" &&
    typeof item.createdAt === "string" &&
    Array.isArray(item.steps) &&
    item.steps.every((step: unknown) => {
      if (!step || typeof step !== "object") return false;
      const s = step as Partial<ProcessStep>;
      return (
        typeof s.id === "string" &&
        typeof s.name === "string" &&
        typeof s.workMinutes === "number" &&
        Number.isFinite(s.workMinutes) &&
        s.workMinutes >= 0 &&
        typeof s.waitMinutes === "number" &&
        Number.isFinite(s.waitMinutes) &&
        s.waitMinutes >= 0
      );
    })
  );
}

const pretty = (value: number) =>
  Number(value.toFixed(1)).toLocaleString("ru-RU");

export default function ProcessesPage() {
  const [processes, setProcesses] = useState<BusinessProcess[]>([DEMO_PROCESS]);
  const [selectedId, setSelectedId] = useState(DEMO_PROCESS.id);
  const [newName, setNewName] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [storageMessage, setStorageMessage] = useState("Локальные изменения ещё не загружены");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved: unknown = JSON.parse(raw);
        if (saved && typeof saved === "object") {
          const state = saved as { processes?: unknown; selectedId?: unknown };
          if (
            Array.isArray(state.processes) &&
            state.processes.every(validProcess)
          ) {
            const storedProcesses = state.processes as BusinessProcess[];
            setProcesses(storedProcesses);
            const storedId = typeof state.selectedId === "string" ? state.selectedId : "";
            setSelectedId(
              storedProcesses.find((p) => p.id === storedId)?.id ??
              storedProcesses[0]?.id ??
              "",
            );
          }
        }
      }
    } catch {
      setStorageMessage("Не удалось прочитать сохранённые данные браузера");
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ processes, selectedId }),
      );
      setStorageMessage("Сохранено в этом браузере");
    } catch {
      setStorageMessage("Сохранение недоступно: проверьте настройки браузера");
    }
  }, [loaded, processes, selectedId]);

  const selected = processes.find((p) => p.id === selectedId) ?? null;
  const metrics = useMemo(
    () => calculateProcessMetrics(selected?.steps ?? []),
    [selected],
  );

  function changeProcess(patch: Partial<BusinessProcess>) {
    setProcesses((current) =>
      current.map((process) =>
        process.id === selectedId ? { ...process, ...patch } : process,
      ),
    );
  }

  function createProcess(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const created: BusinessProcess = {
      id: newId(),
      name,
      description: "",
      steps: [],
      isDemo: false,
      createdAt: new Date().toISOString(),
    };
    setProcesses((current) => [...current, created]);
    setSelectedId(created.id);
    setNewName("");
  }

  function deleteProcess() {
    if (!selected) return;
    if (!window.confirm(`Удалить процесс «${selected.name}»?`)) return;
    const rest = processes.filter((process) => process.id !== selected.id);
    setProcesses(rest);
    setSelectedId(rest[0]?.id ?? "");
  }

  function addStep() {
    if (!selected) return;
    changeProcess({
      steps: [
        ...selected.steps,
        { id: newId(), name: "Новый этап", workMinutes: 0, waitMinutes: 0 },
      ],
    });
  }

  function changeStep(stepId: string, patch: Partial<ProcessStep>) {
    if (!selected) return;
    changeProcess({
      steps: selected.steps.map((step) =>
        step.id === stepId ? { ...step, ...patch } : step,
      ),
    });
  }

  function deleteStep(stepId: string) {
    if (!selected) return;
    changeProcess({ steps: selected.steps.filter((step) => step.id !== stepId) });
  }

  function moveStep(index: number, delta: number) {
    if (!selected) return;
    const destination = index + delta;
    if (destination < 0 || destination >= selected.steps.length) return;
    const reordered = [...selected.steps];
    [reordered[index], reordered[destination]] = [
      reordered[destination],
      reordered[index],
    ];
    changeProcess({ steps: reordered });
  }

  return (
    <main className="min-h-screen bg-[#080d18] text-slate-100">
      <div className="mx-auto max-w-[1450px] px-5 py-8 md:px-10">
        <header className="flex flex-wrap items-start justify-between gap-5 border-b border-white/10 pb-7">
          <div>
            <Link href="/" className="text-xs font-bold tracking-[0.22em] text-cyan-400 hover:text-cyan-200">
              FX / FRICTION X-RAY
            </Link>
            <h1 className="mt-3 text-3xl font-bold tracking-tight md:text-4xl">
              Конструктор процессов
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-400">
              Создавайте процессы, изменяйте этапы и анализируйте затраты времени.
            </p>
          </div>
          <Link href="/" className="rounded-xl border border-white/15 px-4 py-3 text-sm transition hover:bg-white/10">
            ← Аналитика процессов
          </Link>
        </header>

        <div className="mt-7 grid items-start gap-6 lg:grid-cols-[310px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-white/10 bg-[#111b2d] p-5">
            <h2 className="text-lg font-bold">Мои процессы</h2>
            <p className="mt-1 text-xs text-slate-400">{processes.length} процессов</p>
            <form onSubmit={createProcess} className="mt-5 space-y-2">
              <label htmlFor="new-process" className="block text-xs text-slate-300">
                Название нового процесса
              </label>
              <input
                id="new-process"
                type="text"
                maxLength={100}
                placeholder="Например: обработка заказа"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#080d18] px-3 py-3 text-sm outline-none focus:border-cyan-400"
              />
              <button type="submit" disabled={!newName.trim()} className="w-full rounded-lg bg-cyan-400 px-3 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-40">
                + Создать процесс
              </button>
            </form>

            <div className="mt-6 space-y-2">
              {processes.map((process) => (
                <button
                  key={process.id}
                  type="button"
                  onClick={() => setSelectedId(process.id)}
                  className={`w-full rounded-xl border px-4 py-3 text-left transition ${
                    selectedId === process.id
                      ? "border-cyan-400/50 bg-cyan-400/10"
                      : "border-white/10 bg-white/[0.02] hover:bg-white/10"
                  }`}
                >
                  <span className="block break-words text-sm font-semibold">{process.name || "Без названия"}</span>
                  <span className="mt-1 block text-xs text-slate-400">
                    {process.steps.length} этапов{process.isDemo ? " · ДЕМО" : ""}
                  </span>
                </button>
              ))}
              {!processes.length && (
                <p className="rounded-lg border border-dashed border-white/15 p-4 text-sm text-slate-400">
                  Создайте первый процесс выше.
                </p>
              )}
            </div>
            <p className="mt-6 rounded-xl border border-white/10 bg-[#080d18] p-3 text-xs leading-5 text-slate-400">
              {loaded ? storageMessage : "Загрузка данных..."}. Данные пока не отправляются на сервер.
            </p>
          </aside>

          <section className="min-w-0 space-y-6">
            {!selected ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-[#111b2d] p-10 text-center text-slate-400">
                Выберите процесс или создайте новый.
              </div>
            ) : (
              <>
                <div className="rounded-2xl border border-white/10 bg-[#111b2d] p-5 md:p-7">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-400">Настройки процесса</p>
                      <h2 className="mt-2 text-xl font-bold">{selected.name || "Без названия"}</h2>
                    </div>
                    <button type="button" onClick={deleteProcess} className="rounded-lg border border-rose-400/30 px-3 py-2 text-xs text-rose-300 hover:bg-rose-400/10">
                      Удалить процесс
                    </button>
                  </div>
                  {selected.isDemo && <p className="mt-3 text-xs font-medium text-amber-300">Демонстрационные данные: цифры не являются результатами реального исследования.</p>}
                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    <label className="block text-xs text-slate-400">
                      Название процесса
                      <input
                        type="text"
                        maxLength={100}
                        value={selected.name}
                        onChange={(event) => changeProcess({ name: event.target.value })}
                        className="mt-2 w-full rounded-lg border border-white/15 bg-[#080d18] px-3 py-3 text-sm text-white outline-none focus:border-cyan-400"
                      />
                    </label>
                    <label className="block text-xs text-slate-400">
                      Описание
                      <input
                        type="text"
                        maxLength={200}
                        value={selected.description}
                        onChange={(event) => changeProcess({ description: event.target.value })}
                        className="mt-2 w-full rounded-lg border border-white/15 bg-[#080d18] px-3 py-3 text-sm text-white outline-none focus:border-cyan-400"
                      />
                    </label>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    { label: "Время работы", number: metrics.workMinutes, suffix: "мин" },
                    { label: "Время ожидания", number: metrics.waitMinutes, suffix: "мин" },
                    { label: "Полный цикл", number: metrics.cycleMinutes, suffix: "мин" },
                  ].map((metric) => (
                    <div key={metric.label} className="rounded-2xl border border-white/10 bg-[#111b2d] p-5">
                      <p className="text-xs text-slate-400">{metric.label}</p>
                      <p className="mt-3 text-2xl font-bold">{pretty(metric.number)} <span className="text-base text-cyan-300">{metric.suffix}</span></p>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#111b2d] p-5 md:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="text-xl font-bold">Этапы процесса</h2>
                      <p className="mt-1 text-xs text-slate-400">Последовательная модель: работа + ожидание по каждому этапу.</p>
                    </div>
                    <button type="button" onClick={addStep} className="rounded-xl bg-cyan-400 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-300">
                      + Добавить этап
                    </button>
                  </div>

                  <div className="mt-6 space-y-3">
                    {selected.steps.map((step, index) => {
                      const duration = step.workMinutes + step.waitMinutes;
                      const workWidth = duration ? (step.workMinutes / duration) * 100 : 0;
                      return (
                        <div key={step.id} className="rounded-xl border border-white/10 bg-[#080d18] p-4">
                          <div className="mb-4 flex items-center justify-between gap-3">
                            <span className="text-xs font-bold uppercase tracking-wider text-cyan-400">Этап {index + 1}</span>
                            <div className="flex items-center gap-2">
                              <button type="button" title="Выше" aria-label="Переместить этап вверх" onClick={() => moveStep(index, -1)} disabled={index === 0} className="rounded border border-white/15 px-2 py-1 text-xs disabled:opacity-25">↑</button>
                              <button type="button" title="Ниже" aria-label="Переместить этап вниз" onClick={() => moveStep(index, 1)} disabled={index === selected.steps.length - 1} className="rounded border border-white/15 px-2 py-1 text-xs disabled:opacity-25">↓</button>
                              <button type="button" onClick={() => deleteStep(step.id)} className="rounded border border-rose-400/30 px-2 py-1 text-xs text-rose-300">Удалить</button>
                            </div>
                          </div>
                          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_125px_125px]">
                            <label className="block min-w-0 text-xs text-slate-400">
                              Название этапа
                              <input type="text" value={step.name} maxLength={100} onChange={(event) => changeStep(step.id, { name: event.target.value })} className="mt-2 w-full rounded-lg border border-white/15 bg-[#111b2d] px-3 py-2 text-sm text-white outline-none focus:border-cyan-400" />
                            </label>
                            <label className="block text-xs text-slate-400">
                              Работа, мин
                              <input type="number" min="0" max="100000" step="1" value={step.workMinutes} onChange={(event) => changeStep(step.id, { workMinutes: safeMinutes(event.target.value) })} className="mt-2 w-full rounded-lg border border-white/15 bg-[#111b2d] px-3 py-2 text-sm text-white outline-none focus:border-cyan-400" />
                            </label>
                            <label className="block text-xs text-slate-400">
                              Ожидание, мин
                              <input type="number" min="0" max="100000" step="1" value={step.waitMinutes} onChange={(event) => changeStep(step.id, { waitMinutes: safeMinutes(event.target.value) })} className="mt-2 w-full rounded-lg border border-white/15 bg-[#111b2d] px-3 py-2 text-sm text-white outline-none focus:border-cyan-400" />
                            </label>
                          </div>
                          <div className="mt-4 flex items-center gap-3">
                            <div className="flex h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                              <div style={{ width: `${workWidth}%` }} className="bg-cyan-400" />
                              <div className="flex-1 bg-orange-400" />
                            </div>
                            <span className="w-20 text-right text-xs font-semibold text-cyan-300">{pretty(duration)} мин</span>
                          </div>
                        </div>
                      );
                    })}
                    {!selected.steps.length && (
                      <p className="rounded-xl border border-dashed border-white/15 p-7 text-center text-sm text-slate-400">Пока нет этапов. Нажмите «Добавить этап».</p>
                    )}
                  </div>

                  <div className="mt-6 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm">
                    <p className="font-semibold text-amber-300">Точка внимания</p>
                    {metrics.slowestWaitingStep ? (
                      <p className="mt-2 text-slate-300">Максимальное ожидание: «{metrics.slowestWaitingStep.name}» — {pretty(metrics.slowestWaitingStep.waitMinutes)} мин. Доля ожидания во всём цикле: {pretty(metrics.waitingPercentage)}%.</p>
                    ) : (
                      <p className="mt-2 text-slate-400">Для анализа добавьте хотя бы один этап.</p>
                    )}
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
        <p className="mt-8 text-center text-xs text-slate-500">Friction X-Ray · Учебный прототип · Данные хранятся только в этом браузере</p>
      </div>
    </main>
  );
}
