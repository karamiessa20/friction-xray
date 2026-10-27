"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { BusinessProcess } from "@/types/process";
import { CloudShell } from "@/components/cloud-shell";
import { createClient } from "@/lib/supabase/client";
import { listCloudProcesses } from "@/lib/cloud-editor";
import { loadCloudDataset, datasetCompatible } from "@/lib/cloud-datasets";
import { getPreferredCloudProcessId, setPreferredCloudProcessId } from "@/lib/cloud-selection";
import { summarizeEvents, type EventDataset } from "@/lib/event-analysis";
import { calculateProcessMetrics } from "@/lib/process-metrics";
import { calculateEconomicScenario, DEFAULT_ECONOMICS } from "@/lib/economic-analysis";
import { compareSources, sourcesMatch } from "@/lib/cloud-source";

type Check = { title: string; result: "ok" | "warn" | "fail"; detail: string };
const format = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);
const btn = "rounded-xl border border-white/20 px-4 py-3 text-sm font-semibold hover:bg-white/10 disabled:opacity-50";

export default function QualityPage() {
  const supabase = useMemo(() => createClient(), []);
  const [processes, setProcesses] = useState<BusinessProcess[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [dataset, setDataset] = useState<EventDataset | null>(null);
  const [userReady, setUserReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [datasetLoading, setDatasetLoading] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const { data, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      setUserReady(Boolean(data.user));
      if (!data.user) { setProcesses([]); setDataset(null); return; }
      const rows = await listCloudProcesses(supabase);
      setProcesses(rows);
      setSelectedId(old => {
        const preferred = old || getPreferredCloudProcessId();
        return rows.some(p => p.id === preferred) ? preferred : (rows[0]?.id ?? "");
      });
    } catch (e) { setError(e instanceof Error ? e.message : "Ошибка диагностики PostgreSQL."); }
    finally { setLoading(false); }
  }, [supabase]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    let active = true;
    setDataset(null); setDatasetLoading(Boolean(selectedId && userReady));
    if (!selectedId || !userReady) return;
    void loadCloudDataset(supabase, selectedId).then(value => {
      if (active) { setDataset(value); setDatasetLoading(false); }
    }).catch(e => {
      if (active) { setError(e instanceof Error ? e.message : "Ошибка CSV."); setDatasetLoading(false); }
    });
    return () => { active = false; };
  }, [supabase, selectedId, userReady]);

  const selected = processes.find(p => p.id === selectedId) ?? null;
  const compatible = Boolean(selected && dataset && datasetCompatible(selected, dataset));
  const csv = selected && dataset && compatible ? summarizeEvents(selected.steps, dataset.entries) : null;
  const metrics = selected ? calculateProcessMetrics(selected.steps) : null;
  const baseScenario = selected && metrics?.slowestWaitingStep
    ? calculateEconomicScenario(selected.steps, { ...DEFAULT_ECONOMICS, stageId: metrics.slowestWaitingStep.id })
    : null;
  const comparison = selected && csv ? compareSources(selected.steps, csv.stageAverages) : [];
  const csvIsIdentical = Boolean(csv && sourcesMatch(comparison));
  const hasValidStages = Boolean(selected && selected.steps.length > 0 && selected.steps.every(s =>
    Boolean(s.id && s.name.trim()) && Number.isFinite(s.workMinutes) && Number.isFinite(s.waitMinutes) &&
    s.workMinutes >= 0 && s.waitMinutes >= 0,
  ));
  const checks: Check[] = [
    { title: "Авторизация", result: userReady ? "ok" : "fail", detail: userReady ? "Действующий пользователь подтверждён Supabase Auth." : "Войдите через /login." },
    { title: "Доступ к PostgreSQL", result: userReady && !error ? "ok" : "fail", detail: !error ? `Доступных процессов: ${processes.length}.` : error },
    { title: "Выбор процесса", result: selected ? "ok" : "warn", detail: selected ? selected.name : "Выберите или создайте процесс." },
    { title: "Данные этапов", result: hasValidStages ? "ok" : "fail", detail: hasValidStages ? `${selected?.steps.length} этапов; значения числовые и неотрицательные.` : "Отсутствуют этапы или недопустимы значения." },
    { title: "Последовательная модель", result: selected && metrics ? "ok" : "warn", detail: metrics ? `Работа: ${format(metrics.workMinutes)} мин; ожидание: ${format(metrics.waitMinutes)} мин; цикл: ${format(metrics.cycleMinutes)} мин.` : "Нет доступных метрик." },
    { title: "Модель улучшения", result: baseScenario ? "ok" : "warn", detail: baseScenario ? `Сценарный цикл: ${format(baseScenario.optimizedCycleMinutes)} мин. Это оценка, не фактический результат.` : "Укажите корректные этапы для моделирования." },
    { title: "CSV-журнал", result: datasetLoading ? "warn" : !dataset ? "warn" : compatible ? "ok" : "fail", detail: datasetLoading ? "Чтение журнала..." : !dataset ? "Журнал не загружен (необязателен для расчёта по оценкам)." : compatible ? `Подтверждён CSV: ${csv?.caseCount} завершённых заявок.` : "Старый или несовместимый CSV: нужно повторить импорт." },
    { title: "Различие источников", result: !csv ? "warn" : "ok", detail: !csv ? "Нельзя сравнивать без проверенного CSV." : csvIsIdentical ? "Средние CSV совпадают с оценками. Это ожидаемо для стандартного демонстрационного файла." : `Средние различаются: оценка ${format(metrics?.cycleMinutes ?? 0)}, CSV ${format(csv.averageCycleMinutes)} мин.` },
    { title: "Проверка RLS другим аккаунтом", result: "warn", detail: "Не проверяется с одного аккаунта. Перед публикацией нужна отдельная негативная проверка пользователем B." },
  ];
  const okCount = checks.filter(x => x.result === "ok").length;

  function downloadProtocol() {
    const lines = [
      "FRICTION X-RAY — ПРОТОКОЛ ПРОВЕРКИ v1.1",
      `Создан: ${new Date().toISOString()}`,
      "Примечание: автоматические проверки клиента не заменяют независимый тест RLS.",
      `Процесс: ${selected?.name ?? "не выбран"}`,
      `Источник: оценки этапов PostgreSQL${csv ? "; проверенный CSV доступен" : ""}`,
      "",
      ...checks.map((c, i) => `${i + 1}. [${c.result.toUpperCase()}] ${c.title}: ${c.detail}`),
      "", "Результат: " + okCount + " из " + checks.length + " проверок OK.",
      "Финансовые значения являются предположениями, а не доказанной денежной экономией.",
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const element = document.createElement("a");
    element.href = url; element.download = "friction-xray-quality-protocol-v1.1.txt";
    element.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  }

  return <CloudShell active="quality" eyebrow="Friction X-Ray · Quality Control v1.1"
    title="Аудит качества данных" description="Проверки корректности, происхождения показателей и готовности к защите"
    actions={<><button className={btn} onClick={() => void refresh()} disabled={loading}>{loading ? "Проверяем..." : "↻ Проверить сейчас"}</button>
      <button className={btn} onClick={downloadProtocol} disabled={loading || !userReady}>Скачать протокол .txt</button></>}>
    <p role="status" className="mt-5 text-sm text-slate-300">{loading ? "Получаем данные..." : error ? `Ошибка: ${error}` : `Результат автоматических проверок: ${okCount} из ${checks.length} OK.`}</p>
    {!userReady && !loading ? <Link href="/login" className="mt-5 inline-block rounded-xl bg-cyan-400 px-5 py-3 text-slate-950">Войти в аккаунт</Link> : <>
      <div className="mt-6 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <label className="text-sm">Процесс из PostgreSQL
          <select className="mt-3 w-full rounded-xl border border-white/15 bg-[#080d18] p-3" value={selectedId}
            onChange={e => { setSelectedId(e.target.value); setPreferredCloudProcessId(e.target.value); }}>
            {processes.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <p className="mt-3 text-xs text-slate-400">Этот аудит ничего не меняет в базе и не удаляет CSV.</p>
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        {checks.map((check, index) => <section key={index} className="rounded-2xl border border-white/10 bg-[#111b2d] p-5">
          <p className="text-sm font-semibold text-white">{check.title} <span className={`ml-2 rounded-full px-2 py-1 text-xs ${check.result === "ok" ? "bg-emerald-500/15 text-emerald-300" : check.result === "fail" ? "bg-rose-500/15 text-rose-300" : "bg-amber-500/15 text-amber-300"}`}>{check.result.toUpperCase()}</span></p>
          <p className="mt-3 text-sm leading-6 text-slate-300">{check.detail}</p>
        </section>)}
      </div>
      {csv && <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-6">
        <h2 className="text-xl font-bold">Доказательство источника данных</h2>
        <p className="mt-2 text-sm text-slate-300">CSV: {dataset?.fileName}; заявок: {csv.caseCount}. Сравнение с оценкой из конструктора:</p>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div className="rounded-xl bg-[#080d18] p-4"><p className="text-xs text-slate-400">Оценка цикла</p><p className="mt-2 text-xl font-bold">{format(metrics?.cycleMinutes ?? 0)} мин</p></div>
          <div className="rounded-xl bg-[#080d18] p-4"><p className="text-xs text-slate-400">Среднее CSV</p><p className="mt-2 text-xl font-bold text-cyan-300">{format(csv.averageCycleMinutes)} мин</p></div>
          <div className="rounded-xl bg-[#080d18] p-4"><p className="text-xs text-slate-400">Разница</p><p className="mt-2 text-xl font-bold">{format(csv.averageCycleMinutes - (metrics?.cycleMinutes ?? 0))} мин</p></div>
        </div>
        <p className="mt-4 text-xs text-amber-200">{csvIsIdentical ? "Текущий CSV воспроизводит исходные оценки. Для наглядной проверки скачайте отличающийся демо-вариант в Центре данных." : "CSV отличается от оценок: переключение источника будет видно численно."}</p>
      </section>}
      <section className="mt-6 rounded-xl border border-amber-400/20 bg-amber-400/5 p-5 text-sm leading-6 text-amber-100">
        <h2 className="font-bold">Ограничения учебного прототипа</h2>
        Проверки этой страницы показывают корректность доступных данных, но не подтверждают безопасность других аккаунтов, конкурентные изменения, устойчивость при отказе сети или реальный денежный эффект. RLS необходимо испытать с отдельным вторым пользователем перед публичным развёртыванием.
      </section>
    </>}
  </CloudShell>;
}
