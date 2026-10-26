
"use client";

import { useState } from "react";

type ProcessStep = {
  id: number;
  name: string;
  work: number;
  wait: number;
};

const initialSteps: ProcessStep[] = [
  { id: 1, name: "Получение заявки", work: 8, wait: 2 },
  { id: 2, name: "Проверка документов", work: 12, wait: 15 },
  { id: 3, name: "Согласование", work: 5, wait: 65 },
  { id: 4, name: "Подтверждение", work: 10, wait: 3 },
];

const format = (n: number) =>
  Number(n.toFixed(1)).toLocaleString("ru-RU");

export default function Home() {
  const [steps, setSteps] = useState(initialSteps);
  const [reduction, setReduction] = useState(50);

  const work = steps.reduce((sum, s) => sum + s.work, 0);
  const wait = steps.reduce((sum, s) => sum + s.wait, 0);
  const total = work + wait;
  const worst = steps.reduce((a, b) =>
    a.wait >= b.wait ? a : b
  );
  const saved = (worst.wait * reduction) / 100;
  const optimized = total - saved;
  const improvement = total ? (saved / total) * 100 : 0;
  const maximum = Math.max(
    1,
    ...steps.map((s) => s.work + s.wait)
  );

  function updateStep(
    id: number,
    field: "work" | "wait",
    value: string
  ) {
    const number = Math.max(
      0,
      Math.min(100000, Number(value) || 0)
    );
    setSteps((previous) =>
      previous.map((s) =>
        s.id === id ? { ...s, [field]: number } : s
      )
    );
  }

  return (
    <main className="min-h-screen bg-[#080d18] text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-[1600px]">
        <aside className="hidden w-64 shrink-0 border-r border-white/10 bg-[#0d1423] p-7 lg:block">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-400 font-black text-slate-950">
              FX
            </div>
            <div>
              <p className="font-bold tracking-wide">FRICTION</p>
              <p className="text-xs tracking-[0.3em] text-cyan-400">
                X-RAY
              </p>
            </div>
          </div>

          <div className="mt-14 space-y-3 text-sm">
            <p className="text-xs uppercase tracking-widest text-slate-500">
              Рабочая область
            </p>
            <div className="rounded-lg border border-cyan-400/20 bg-cyan-400/10 px-4 py-3 font-semibold text-cyan-300">
              Аналитика процессов
            </div>
            <div className="px-4 py-3 text-slate-500">
              Конструктор процессов
            </div>
            <div className="px-4 py-3 text-slate-500">
              Центр данных
            </div>
            <div className="px-4 py-3 text-slate-500">
              Отчёты
            </div>
          </div>

          <div className="mt-16 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm">
            <p className="font-semibold text-cyan-300">
              Prototype v0.1
            </p>
            <p className="mt-2 text-slate-400">
              Интерактивная демонстрация анализа бизнес-процессов.
            </p>
          </div>
        </aside>

        <section className="min-w-0 flex-1 p-5 md:p-10">
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-8">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.25em] text-cyan-400">
                Process Intelligence / Overview
              </p>
              <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
                Аналитика процессов
              </h1>
              <p className="mt-3 text-sm text-slate-400">
                Выявление потерь времени и моделирование улучшений
              </p>
            </div>
            <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-xs font-semibold text-amber-300">
              ДЕМО-ДАННЫЕ
            </span>
          </header>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[
              {
                label: "Текущее время цикла",
                value: `${format(total)} мин`,
                note: "Общее время процесса",
              },
              {
                label: "После улучшения",
                value: `${format(optimized)} мин`,
                note: "Расчётный сценарий",
              },
              {
                label: "Сокращение времени",
                value: `${format(improvement)}%`,
                note: `${format(saved)} мин на заявку`,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-white/10 bg-[#111b2d] p-6"
              >
                <p className="text-sm text-slate-400">
                  {item.label}
                </p>
                <p className="mt-4 text-3xl font-bold tracking-tight text-white">
                  {item.value}
                </p>
                <p className="mt-2 text-xs text-cyan-300">
                  {item.note}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
            <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
              <div className="mb-6">
                <h2 className="text-xl font-bold">
                  Карта процесса
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  Обработка студенческой заявки
                </p>
              </div>

              <div className="space-y-6">
                {steps.map((step) => (
                  <div key={step.id}>
                    <div className="mb-3 flex items-center justify-between gap-3 text-sm">
                      <span className="font-medium">
                        {step.name}
                      </span>
                      <span className="font-mono text-cyan-300">
                        {format(step.work + step.wait)} мин
                      </span>
                    </div>

                    <div className="h-3 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="flex h-full overflow-hidden rounded-full"
                        style={{
                          width: `${
                            ((step.work + step.wait) / maximum) *
                            100
                          }%`,
                        }}
                      >
                        <div
                          className="h-full bg-cyan-400"
                          style={{
                            width: `${
                              step.work + step.wait
                                ? (step.work /
                                    (step.work + step.wait)) *
                                  100
                                : 0
                            }%`,
                          }}
                        />
                        <div className="h-full flex-1 bg-orange-400" />
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-3">
                      {(["work", "wait"] as const).map((field) => (
                        <label
                          key={field}
                          className="text-xs text-slate-400"
                        >
                          {field === "work"
                            ? "Работа (мин)"
                            : "Ожидание (мин)"}
                          <input
                            type="number"
                            min="0"
                            max="100000"
                            step="1"
                            value={step[field]}
                            onChange={(e) =>
                              updateStep(
                                step.id,
                                field,
                                e.target.value
                              )
                            }
                            className="mt-2 w-full rounded-lg border border-white/10 bg-[#080d18] px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-7 flex flex-wrap gap-5 border-t border-white/10 pt-5 text-xs text-slate-400">
                <span>
                  <span className="mr-2 text-cyan-400">●</span>
                  Время работы: {format(work)} мин
                </span>
                <span>
                  <span className="mr-2 text-orange-400">●</span>
                  Время ожидания: {format(wait)} мин
                </span>
              </div>
            </section>

            <section className="rounded-2xl border border-white/10 bg-[#111b2d] p-6">
              <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
                Simulation Lab
              </p>
              <h2 className="mt-3 text-xl font-bold">
                Моделирование улучшений
              </h2>
              <p className="mt-3 text-sm leading-6 text-slate-400">
                Система находит этап с максимальным временем
                ожидания и рассчитывает эффект от его сокращения.
              </p>

              <div className="mt-7 rounded-xl border border-orange-400/20 bg-orange-400/5 p-4">
                <p className="text-xs text-orange-300">
                  Самое длительное ожидание
                </p>
                <p className="mt-2 font-semibold">
                  {worst.name}
                </p>
                <p className="mt-1 text-sm text-slate-400">
                  {format(worst.wait)} мин
                </p>
              </div>

              <label className="mt-8 block text-sm">
                <span className="flex justify-between gap-3">
                  <span>Сокращение ожидания</span>
                  <span className="font-bold text-cyan-300">
                    {reduction}%
                  </span>
                </span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={reduction}
                  onChange={(e) =>
                    setReduction(Number(e.target.value))
                  }
                  className="mt-5 w-full accent-cyan-400"
                />
              </label>

              <div className="mt-8 rounded-xl bg-[#080d18] p-5">
                <p className="text-xs text-slate-400">
                  Потенциальная экономия времени
                </p>
                <p className="mt-3 text-3xl font-bold text-emerald-400">
                  {format(saved)} мин
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Оценка по введённым параметрам
                </p>
              </div>

              <button
                onClick={() => {
                  setSteps(initialSteps);
                  setReduction(50);
                }}
                className="mt-6 w-full cursor-pointer rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold transition hover:bg-white/10"
              >
                Сбросить демо-данные
              </button>
            </section>
          </div>

          <p className="mt-8 text-center text-xs text-slate-500">
            Friction X-Ray · Учебный прототип ·
            Расчёты основаны на демонстрационных данных
          </p>
        </section>
      </div>
    </main>
  );
}
