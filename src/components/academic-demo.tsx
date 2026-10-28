"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CloudShell } from "@/components/cloud-shell";

/**
 * FX_ACADEMIC_V25: guided university presentation, synthetic examples only.
 * No credentials, database queries, data writes, tracking, or role changes.
 */
type DemoStep = {
  label: string;
  subtitle: string;
  route: string;
  action: string;
  expect: string;
  speak: string;
  warning?: string;
  minutes: number;
};

const steps: DemoStep[] = [
  {
    label: "Проблема и продукт", subtitle: "Что решает Friction X-Ray",
    route: "/", action: "Показать публичную страницу и преимущества платформы.",
    expect: "Описание продукта доступно посетителю; аналитические разделы требуют входа.",
    speak: "Мы разработали инструмент для поиска задержек в бизнес-процессах, проверки гипотез и обоснования управленческих решений.",
    minutes: 1,
  },
  {
    label: "Рабочая область", subtitle: "Личный доступ к процессам",
    route: "/workspace", action: "Войти в демо-аккаунт и открыть свои процессы.",
    expect: "Показываются только процессы, доступные текущему пользователю.",
    speak: "Пользователь видит свою рабочую область; доступ к данным разграничен на уровне процессов.",
    minutes: 1,
  },
  {
    label: "План и факт", subtitle: "Расхождения плановых оценок и CSV",
    route: "/plan-vs-actual", action: "Нажать «Демо (43 → 49 мин)» и показать отклонения по этапам.",
    expect: "План: 43 мин; среднее CSV: 49 мин; разница: +6 мин (+13,95 %).",
    speak: "В синтетическом примере ожидалось 43 минуты, а среднее по журналу составляет 49 минут. Разница — 6 минут.",
    warning: "Синтетические записи; это не статистика реальной организации.",
    minutes: 1,
  },
  {
    label: "Узкое место и сценарий", subtitle: "От причины для проверки к гипотезе",
    route: "/decision-brief", action: "Нажать «Демо: план 43 / CSV 49 мин», выбрать «Среднее CSV», сократить ожидание на 50 %.",
    expect: "Ожидание этапа «Проверка заявки»: 32 мин; цикл: 49 → 33 мин; −16 мин (−32,65 %).",
    speak: "Система выделяет этап с максимальным ожиданием. Если предположить сокращение этого ожидания вдвое, цикл может уменьшиться с 49 до 33 минут.",
    warning: "Это сценарий на исходных данных CSV, а не доказанный эффект внедрения.",
    minutes: 1,
  },
  {
    label: "Экономический эффект", subtitle: "Время цикла ≠ экономия денег",
    route: "/economic-intelligence", action: "Нажать «Сбросить демо». Показать сокращение ожидания 50 %, активной работы 20 % и затем переключить работу на 0 %.",
    expect: "49 → 31 мин; 30 ч цикла/мес; 3,33 ч рабочей ёмкости; выгода 1 500 ₽/мес; чистый эффект 1 100 ₽/мес. При 0 % работы — выгода 0 ₽.",
    speak: "Мы отдельно учитываем время ожидания и активный труд. Сокращение ожидания само по себе не доказывает экономию фонда оплаты труда.",
    warning: "Суммы, объём и затраты являются учебными допущениями, а не фактической прибылью.",
    minutes: 2,
  },
  {
    label: "Единый отчёт", subtitle: "Зафиксировать расчёты и ограничения",
    route: "/decision-brief", action: "Вернуть «Среднее CSV», 50 % сокращения ожидания. Нажать «Скачать единый PDF».",
    expect: "PDF содержит название процесса, источник данных, сравнение, гипотезу и оговорки.",
    speak: "Результат оформляется в аналитическую записку: от источника данных до ограничений и выводов для управленческого решения.",
    minutes: 1,
  },
  {
    label: "Команда и доступ", subtitle: "Роли на уровне отдельных процессов",
    route: "/management", action: "Показать собственные и приглашённые процессы, роли владельца, редактора и наблюдателя.",
    expect: "Участники и роли видны согласно правам доступа; обычный пользователь не становится глобальным администратором.",
    speak: "Система поддерживает работу в команде и разграничение доступа к конкретному процессу. Полноценная мультитенантная SaaS-модель остаётся перспективой развития.",
    warning: "Не показывайте личные идентификаторы участников в записи или публичном докладе.",
    minutes: 1,
  },
];

const storeKey = "fx-academic-v25-progress";
const button = "rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold transition hover:border-cyan-400/40 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40";

export default function AcademicDemo() {
  const [stepIndex, setStepIndex] = useState(0);
  const [done, setDone] = useState<number[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(storeKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) setDone(parsed.filter((v): v is number => Number.isInteger(v) && v >= 0 && v < steps.length));
      }
    } catch { /* private mode or corrupt local state: continue without persistence */ }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try { window.sessionStorage.setItem(storeKey, JSON.stringify(done)); } catch { /* optional only */ }
  }, [done, ready]);
  const current = steps[stepIndex];
  const duration = useMemo(() => steps.reduce((sum, s) => sum + s.minutes, 0), []);
  const complete = done.length;
  const progress = Math.round((complete / steps.length) * 100);
  const markDone = () => {
    setDone(prev => prev.includes(stepIndex) ? prev : [...prev, stepIndex]);
    if (stepIndex < steps.length - 1) setStepIndex(stepIndex + 1);
  };

  return <CloudShell
    active="academic-demo"
    eyebrow="FRICTION X-RAY · АКАДЕМИЧЕСКАЯ ЗАЩИТА · V2.5"
    title="Режим защиты проекта"
    description="Воспроизводимый маршрут демонстрации: проблема → данные → гипотеза → экономика → отчёт → права доступа."
    actions={<Link href="/workspace" className={button}>Вернуться в рабочую область ↗</Link>}
  >
    <section className="mt-6 rounded-3xl border border-cyan-300/20 bg-gradient-to-br from-[#18334a] via-[#11253a] to-[#101a2b] p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-3 py-1 text-xs font-bold tracking-[.14em] text-cyan-200">ПРЕЗЕНТАЦИОННЫЙ МАРШРУТ</span>
        <span className="text-xs font-semibold text-slate-300">≈ {duration} минут · {steps.length} шагов</span>
      </div>
      <h2 className="mt-5 max-w-3xl text-2xl font-extrabold leading-tight sm:text-3xl">От цифровых данных к обоснованному управленческому решению.</h2>
      <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-300">Эта страница служит подсказкой докладчика. Она ничего не отправляет в PostgreSQL и не изменяет роли. Переходы открываются в новой вкладке, чтобы сохранить последовательность показа.</p>
      <div className="mt-6 flex items-center justify-between gap-3 text-sm"><span>Готовность демонстрации</span><strong className="text-cyan-200">{complete} / {steps.length} · {progress}%</strong></div>
      <div role="progressbar" aria-label="Готовность демонстрации" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="mt-2 h-2 overflow-hidden rounded-full bg-black/30"><div className="h-full rounded-full bg-cyan-300 transition-all" style={{ width: `${progress}%` }}/></div>
    </section>

    <section className="mt-6 grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
      <nav aria-label="Этапы защиты" className="rounded-2xl border border-white/10 bg-[#111b2d] p-3">
        <h2 className="px-2 py-3 text-xs font-bold uppercase tracking-widest text-slate-400">Маршрут</h2>
        <div className="space-y-1">
          {steps.map((item, index) => <button key={item.label} type="button" onClick={() => setStepIndex(index)} aria-current={stepIndex === index ? "step" : undefined}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition ${stepIndex === index ? "bg-cyan-300/10 text-cyan-200" : "text-slate-300 hover:bg-white/5"}`}>
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-black ${done.includes(index) ? "bg-emerald-400/20 text-emerald-300" : "bg-white/10 text-slate-300"}`}>{done.includes(index) ? "✓" : String(index + 1).padStart(2, "0")}</span>
            <span className="min-w-0"><span className="block font-semibold">{item.label}</span><span className="block text-xs text-slate-500">{item.minutes} мин</span></span>
          </button>)}
        </div>
      </nav>

      <article className="rounded-2xl border border-white/10 bg-[#111b2d] p-6 sm:p-8" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-bold uppercase tracking-[.15em] text-cyan-300">ШАГ {String(stepIndex + 1).padStart(2, "0")} / {steps.length}</span><span className="text-xs text-slate-500">{current.minutes} мин для показа</span></div>
        <h2 className="mt-4 text-2xl font-bold sm:text-3xl">{current.label}</h2>
        <p className="mt-2 text-slate-400">{current.subtitle}</p>
        <div className="mt-6 space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#080f1c] p-5"><h3 className="text-xs font-bold uppercase tracking-[.14em] text-cyan-300">ЧТО СДЕЛАТЬ НА ЭКРАНЕ</h3><p className="mt-3 text-sm leading-7 text-slate-200">{current.action}</p><Link href={current.route} target="_blank" rel="noopener noreferrer" className="mt-4 inline-block rounded-xl bg-cyan-300 px-5 py-3 text-sm font-bold text-[#08111d] transition hover:bg-cyan-200">Открыть страницу: {current.route} ↗</Link></div>
          <div className="rounded-xl border border-emerald-300/15 bg-emerald-300/5 p-5"><h3 className="text-xs font-bold uppercase tracking-[.14em] text-emerald-300">ОЖИДАЕМЫЙ РЕЗУЛЬТАТ</h3><p className="mt-2 text-sm leading-7 text-slate-200">{current.expect}</p></div>
          <div className="rounded-xl border border-white/10 bg-[#0b1626] p-5"><h3 className="text-xs font-bold uppercase tracking-[.14em] text-slate-400">ТЕКСТ ДЛЯ ОБЪЯСНЕНИЯ</h3><p className="mt-3 text-base leading-8 text-white">«{current.speak}»</p></div>
          {current.warning && <p className="rounded-xl border border-amber-300/20 bg-amber-300/5 px-4 py-3 text-sm leading-6 text-amber-100">Важно: {current.warning}</p>}
        </div>
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5">
          <button type="button" className={button} disabled={stepIndex === 0} onClick={() => setStepIndex(x => Math.max(0, x - 1))}>← Назад</button>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} onClick={() => { setDone([]); setStepIndex(0); }}>Начать заново</button>
            <button type="button" onClick={markDone} className="rounded-xl bg-emerald-300 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-200">{stepIndex === steps.length - 1 ? "Отметить финальный шаг ✓" : "Шаг проверен · Далее →"}</button>
          </div>
        </div>
      </article>
    </section>

    <section className="mb-6 mt-6 rounded-2xl border border-amber-300/20 bg-amber-300/5 p-5 text-sm leading-7 text-amber-100">
      <strong>Научная корректность:</strong> 43, 49, 33, 31 мин и рублёвые величины относятся к синтетическим сценариям с разными допущениями. «49 → 33» — только сокращение ожидания, «49 → 31» — сокращение ожидания и активной работы. Экономический результат не подтверждён внедрением. Полноценная SaaS-платформа организаций пока не реализована.
    </section>
  </CloudShell>;
}
