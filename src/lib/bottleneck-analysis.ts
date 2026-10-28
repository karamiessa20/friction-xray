/**
 * Friction X-Ray v1.7 — deterministic, read-only bottleneck ranking.
 * No AI inference, no server calls, no database writes.
 * Assumes process steps run sequentially and input durations are estimates.
 */
export type BottleneckStep = {
  id: string;
  name: string;
  workMinutes: number;
  waitMinutes: number;
};

export type StageDiagnosis = {
  id: string;
  name: string;
  position: number;
  workMinutes: number;
  waitMinutes: number;
  durationMinutes: number;
  waitingSharePercent: number;
  cycleSharePercent: number;
  hypotheticalMinutesSaved: number;
  hypotheticalCycleMinutes: number;
  hypotheticalImprovementPercent: number;
  kind: "wait-heavy" | "wait-present" | "work-heavy" | "empty";
  recommendation: string;
};

export type BottleneckDiagnosis = {
  totalWorkMinutes: number;
  totalWaitMinutes: number;
  baselineCycleMinutes: number;
  waitingPercentOfCycle: number;
  reductionPercent: number;
  ranked: StageDiagnosis[];
  topBottleneck: StageDiagnosis | null;
};

function percentage(numerator: number, denominator: number): number {
  return denominator > 0 ? numerator / denominator * 100 : 0;
}

function classify(work: number, wait: number): StageDiagnosis["kind"] {
  if (wait <= 0 && work <= 0) return "empty";
  if (wait >= work && wait > 0) return "wait-heavy";
  if (wait > 0) return "wait-present";
  return "work-heavy";
}

function recommend(kind: StageDiagnosis["kind"]): string {
  switch (kind) {
    case "wait-heavy": return "Проверить причины ожидания: очереди, согласования и передачу задачи. Причина пока не установлена.";
    case "wait-present": return "Измерить структуру ожидания и проверить возможности сокращения передачи между участниками.";
    case "work-heavy": return "Проверить трудоёмкость, повторяющиеся операции и возможную стандартизацию выполнения.";
    default: return "Уточнить исходные данные: для этапа не указана длительность.";
  }
}

/** Returns null for invalid values, rather than silently producing misleading rankings. */
export function analyzeBottlenecks(
  steps: ReadonlyArray<BottleneckStep>,
  reductionPercent = 50,
): BottleneckDiagnosis | null {
  if (!Array.isArray(steps) || steps.length === 0 || steps.length > 150) return null;
  if (!Number.isFinite(reductionPercent) || reductionPercent < 0 || reductionPercent > 100) return null;
  if (steps.some((s) =>
    !s || typeof s.id !== "string" || typeof s.name !== "string" ||
    !Number.isFinite(s.workMinutes) || !Number.isFinite(s.waitMinutes) ||
    s.workMinutes < 0 || s.waitMinutes < 0 ||
    s.workMinutes > 1_000_000 || s.waitMinutes > 1_000_000
  )) return null;

  const totalWorkMinutes = steps.reduce((a, s) => a + s.workMinutes, 0);
  const totalWaitMinutes = steps.reduce((a, s) => a + s.waitMinutes, 0);
  const baselineCycleMinutes = totalWorkMinutes + totalWaitMinutes;

  const ranked = steps.map((s, i): StageDiagnosis => {
    const saved = s.waitMinutes * reductionPercent / 100;
    const kind = classify(s.workMinutes, s.waitMinutes);
    return {
      id: s.id,
      name: s.name,
      position: i + 1,
      workMinutes: s.workMinutes,
      waitMinutes: s.waitMinutes,
      durationMinutes: s.workMinutes + s.waitMinutes,
      waitingSharePercent: percentage(s.waitMinutes, totalWaitMinutes),
      cycleSharePercent: percentage(s.waitMinutes, baselineCycleMinutes),
      hypotheticalMinutesSaved: saved,
      hypotheticalCycleMinutes: baselineCycleMinutes - saved,
      hypotheticalImprovementPercent: percentage(saved, baselineCycleMinutes),
      kind,
      recommendation: recommend(kind),
    };
  }).sort((a, b) => b.waitMinutes - a.waitMinutes || a.position - b.position);

  return {
    totalWorkMinutes,
    totalWaitMinutes,
    baselineCycleMinutes,
    waitingPercentOfCycle: percentage(totalWaitMinutes, baselineCycleMinutes),
    reductionPercent,
    ranked,
    topBottleneck: ranked.length && ranked[0].waitMinutes > 0 ? ranked[0] : null,
  };
}
