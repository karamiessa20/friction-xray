import Link from "next/link";

const features = [
  { num: "01", tag: "ДИАГНОСТИКА", title: "Найдите узкие места", description: "Рейтинг этапов по ожиданию помогает увидеть, где теряется время. Причины задержек требуют отдельной проверки.", icon: "◉" },
  { num: "02", tag: "ДАННЫЕ", title: "Сравните план и CSV", description: "Сопоставьте оценки этапов со средними значениями из совместимых журналов завершённых заявок.", icon: "≋" },
  { num: "03", tag: "СЦЕНАРИИ", title: "Проверьте гипотезы", description: "Меняйте параметры выбранного этапа и сравнивайте прогнозные результаты без изменения исходных данных.", icon: "↗" },
  { num: "04", tag: "ЭКОНОМИКА", title: "Оцените эффект", description: "Отделяйте сокращение ожидания от потенциальной денежной выгоды. Учитывайте затраты и срок окупаемости.", icon: "₽" },
];

const steps = [
  { number: "01", title: "Опишите процесс", body: "Укажите этапы, продолжительность работы и ожидания." },
  { number: "02", title: "Подключите журнал", body: "Загрузите CSV, чтобы сравнить оценки со статистикой событий." },
  { number: "03", title: "Выберите решение", body: "Найдите задержку, оцените гипотезу и экономические условия." },
  { number: "04", title: "Подготовьте отчёт", body: "Экспортируйте результаты с ограничениями модели и источниками данных." },
];

export default function PublicLanding() {
  return (
    <main className="min-h-screen overflow-hidden bg-[#080e18] text-[#f0f6ff] selection:bg-cyan-400/30">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[700px] bg-[radial-gradient(ellipse_at_71%_8%,rgba(39,180,214,.16),transparent_47%),radial-gradient(ellipse_at_10%_55%,rgba(35,77,127,.18),transparent_48%)]" />
      <div className="relative mx-auto max-w-[1220px] px-5 pb-16 sm:px-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 py-6">
          <Link href="/" className="flex items-center gap-3" aria-label="Friction X-Ray — главная">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-400 text-sm font-black text-slate-950 shadow-[0_0_24px_rgba(34,211,238,.16)]">FX</span>
            <span className="text-sm font-extrabold tracking-[.08em]">FRICTION <span className="text-cyan-300">X-RAY</span></span>
          </Link>
          <nav className="hidden items-center gap-7 text-sm text-slate-300 md:flex" aria-label="Разделы главной страницы">
            <a href="#possibilities" className="transition hover:text-cyan-200">Возможности</a>
            <a href="#workflow" className="transition hover:text-cyan-200">Как работает</a>
            <a href="#economics" className="transition hover:text-cyan-200">Экономика</a>
          </nav>
          <div className="flex flex-wrap gap-2">
            <Link href="/login" className="rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold transition hover:bg-white/10">Войти</Link>
            <Link href="/workspace" className="rounded-xl bg-cyan-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-cyan-300">Рабочая область <span aria-hidden="true">↗</span></Link>
          </div>
        </header>

        <section className="grid items-center gap-12 pb-24 pt-20 lg:grid-cols-[.98fr_1.02fr] lg:gap-14 lg:pt-28" aria-labelledby="hero-title">
          <div>
            <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-cyan-400/10 px-4 py-2 text-[11px] font-extrabold uppercase tracking-[.18em] text-cyan-200">
              <span className="h-2 w-2 rounded-full bg-cyan-400" /> АНАЛИТИКА БИЗНЕС-ПРОЦЕССОВ
            </p>
            <h1 id="hero-title" className="max-w-2xl text-5xl font-extrabold leading-[1.08] tracking-[-.05em] sm:text-6xl xl:text-[70px]">
              Найдите задержки.<br/><span className="text-cyan-300">Обоснуйте</span><br/>решения.
            </h1>
            <p className="mt-7 max-w-xl text-[17px] leading-8 text-slate-300">Friction X-Ray помогает анализировать этапы работы, сравнивать план с CSV-журналами, моделировать улучшения и объяснять их экономический эффект.</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href="/workspace" className="rounded-xl bg-cyan-400 px-6 py-4 text-sm font-extrabold text-slate-950 transition hover:bg-cyan-300">Перейти к анализу <span aria-hidden="true">↗</span></Link>
              <a href="#workflow" className="rounded-xl border border-white/20 bg-white/5 px-6 py-4 text-sm font-semibold text-slate-100 transition hover:bg-white/10">Посмотреть метод</a>
            </div>
            <p className="mt-6 text-xs leading-5 text-slate-500">Учебная демонстрация. Регистрация новых организаций и платные тарифы пока не реализованы.</p>
          </div>
          <div className="relative rounded-[28px] border border-cyan-400/15 bg-[#111c2d] p-4 shadow-[0_26px_100px_rgba(0,0,0,.4)] sm:p-6" aria-label="Иллюстрация аналитического отчёта на синтетических данных">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-5">
              <div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-cyan-300">DECISION BRIEF / ДЕМО</p><p className="mt-2 text-sm font-semibold">Обработка студенческой заявки</p></div>
              <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-3 py-1 text-[11px] font-semibold text-amber-200">Синтетические данные</span>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <div className="rounded-xl border border-white/10 bg-[#0b1422] p-3 sm:p-4"><p className="text-[10px] text-slate-400">План</p><p className="mt-2 text-2xl font-bold sm:text-3xl">43<span className="ml-1 text-xs text-slate-400">мин</span></p></div>
              <div className="rounded-xl border border-white/10 bg-[#0b1422] p-3 sm:p-4"><p className="text-[10px] text-slate-400">CSV</p><p className="mt-2 text-2xl font-bold sm:text-3xl">49<span className="ml-1 text-xs text-slate-400">мин</span></p></div>
              <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 sm:p-4"><p className="text-[10px] text-emerald-200">Сценарий</p><p className="mt-2 text-2xl font-bold text-emerald-300 sm:text-3xl">33<span className="ml-1 text-xs text-emerald-200">мин</span></p></div>
            </div>
            <div className="mt-6 rounded-xl border border-white/10 bg-[#0b1422] p-4 sm:p-5">
              <div className="mb-4 flex justify-between gap-2 text-xs"><span className="font-semibold">Где образуется ожидание?</span><span className="text-slate-400">Среднее CSV / мин</span></div>
              <div className="space-y-5">
                <div><div className="mb-2 flex justify-between gap-3 text-xs"><span className="text-slate-300">Получение заявки</span><span>2</span></div><div className="h-2.5 overflow-hidden rounded-full bg-white/10"><div className="h-full w-[6.25%] rounded-full bg-cyan-400" /></div></div>
                <div><div className="mb-2 flex justify-between gap-3 text-xs"><span className="text-slate-300">Проверка заявки</span><span className="font-bold text-amber-200">32</span></div><div className="h-2.5 overflow-hidden rounded-full bg-white/10"><div className="h-full w-full rounded-full bg-amber-400" /></div></div>
              </div>
              <p className="mt-5 border-t border-white/10 pt-4 text-xs leading-5 text-slate-400">Гипотеза: сократить ожидание проверки на 50%. Расчётный цикл: <strong className="font-bold text-emerald-300">49 → 33 мин</strong>.</p>
            </div>
            <p className="mt-4 text-xs leading-5 text-slate-500">Иллюстрация принципа работы, не скриншот живой системы и не доказанный результат внедрения.</p>
          </div>
        </section>

        <section id="possibilities" className="scroll-mt-10 border-t border-white/10 py-20">
          <div className="mb-9 flex flex-wrap items-end justify-between gap-5"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-cyan-300">ВОЗМОЖНОСТИ</p><h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">От проблемы к решению</h2></div><p className="max-w-md text-sm leading-7 text-slate-400">Четыре взаимосвязанных инструмента вместо набора несвязанных таблиц.</p></div>
          <div className="grid gap-4 md:grid-cols-2">{features.map(feature => <article key={feature.num} className="group rounded-2xl border border-white/10 bg-[#111b2b] p-6 transition hover:border-cyan-400/35"><div className="flex justify-between"><span className="text-xs font-bold tracking-[.2em] text-cyan-300">{feature.tag}</span><span className="text-lg text-slate-500" aria-hidden="true">{feature.icon}</span></div><h3 className="mt-10 text-xl font-bold">{feature.title}</h3><p className="mt-3 max-w-md text-sm leading-7 text-slate-400">{feature.description}</p><p className="mt-6 text-xs text-slate-500">{feature.num} / 04</p></article>)}</div>
        </section>

        <section id="workflow" className="scroll-mt-10 border-t border-white/10 py-20"><p className="text-xs font-bold uppercase tracking-[.2em] text-cyan-300">МЕТОД</p><h2 className="mt-3 max-w-2xl text-3xl font-extrabold sm:text-4xl">Один понятный маршрут аналитика</h2><div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{steps.map(step => <div key={step.number} className="rounded-2xl border border-white/10 bg-white/[.035] p-5"><p className="font-mono text-3xl text-cyan-300">{step.number}</p><h3 className="mt-8 text-lg font-bold">{step.title}</h3><p className="mt-3 text-sm leading-6 text-slate-400">{step.body}</p></div>)}</div></section>

        <section id="economics" className="scroll-mt-10 border-t border-white/10 py-20"><div className="grid items-start gap-9 lg:grid-cols-2"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-cyan-300">ЭКОНОМИЧЕСКОЕ ОБОСНОВАНИЕ</p><h2 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">Сэкономленное ожидание — ещё не деньги.</h2><p className="mt-5 text-sm leading-7 text-slate-400">Модель различает сокращение общего цикла заявки и высвобождение рабочего времени. Денежный эффект зависит от того, можно ли реализовать высвободившийся ресурс, а также от затрат на изменения.</p><Link href="/economic-intelligence" className="mt-7 inline-flex rounded-xl border border-cyan-400/30 px-5 py-3 text-sm font-bold text-cyan-200 transition hover:bg-cyan-400/10">Открыть экономическую модель ↗</Link></div><div className="rounded-2xl border border-white/10 bg-[#111b2b] p-6"><p className="text-xs uppercase tracking-[.12em] text-slate-400">ИЛЛЮСТРАТИВНЫЙ РАСЧЁТ</p><div className="mt-5 space-y-4"><div className="flex justify-between gap-4 border-b border-white/10 pb-4 text-sm"><span className="text-slate-400">Выгода за месяц*</span><strong className="text-emerald-300">1 500 ₽</strong></div><div className="flex justify-between gap-4 border-b border-white/10 pb-4 text-sm"><span className="text-slate-400">Операционные затраты</span><strong>400 ₽</strong></div><div className="flex justify-between gap-4 text-sm"><span className="text-slate-400">Чистый эффект за месяц*</span><strong className="text-xl text-emerald-300">1 100 ₽</strong></div></div><p className="mt-6 text-xs leading-6 text-slate-500">* Синтетические допущения. Это не подтверждённая экономия и не коммерческое обещание.</p></div></div></section>

        <section className="rounded-[28px] border border-cyan-400/20 bg-gradient-to-br from-[#122b3c] via-[#112235] to-[#111b2b] px-6 py-12 sm:px-10"><p className="text-xs font-bold uppercase tracking-[.18em] text-cyan-300">НАЧНИТЕ С АНАЛИЗА</p><h2 className="mt-3 max-w-2xl text-3xl font-extrabold sm:text-4xl">Данные, сценарии и отчёты — в одном месте.</h2><p className="mt-4 max-w-2xl text-sm leading-7 text-slate-300">Войдите с существующим учебным аккаунтом и откройте свою рабочую область. Для демонстрации используются обезличенные или синтетические данные.</p><div className="mt-7 flex flex-wrap gap-3"><Link href="/workspace" className="rounded-xl bg-cyan-400 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-cyan-300">Открыть рабочую область</Link><Link href="/login" className="rounded-xl border border-white/25 px-6 py-3 text-sm font-semibold hover:bg-white/10">Войти в аккаунт</Link></div></section>

        <footer className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-7 text-xs leading-6 text-slate-500"><p>© 2026 Friction X-Ray · Учебный IT-проект</p><p>Аналитическая модель · Прогнозы ≠ доказанный результат · Без публичной регистрации</p></footer>
      </div>
    </main>
  );
}
