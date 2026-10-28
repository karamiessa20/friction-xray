/** Friction X-Ray v1.9 — comparison between planned stage estimates and CSV event averages.
 * Does not access PostgreSQL, does not infer causality and does not modify source data.
 */
import type { ProcessStep } from "@/types/process";

export type StageVariance = {
  id: string;
  name: string;
  plannedWork: number;
  observedWork: number;
  plannedWait: number;
  observedWait: number;
  plannedTotal: number;
  observedTotal: number;
  workDelta: number;
  waitDelta: number;
  totalDelta: number;
  relativeDeltaPercent: number | null;
};

export type PlanActualComparison = {
  caseCount: number;
  stageCount: number;
  plannedWork: number;
  observedWork: number;
  plannedWait: number;
  observedWait: number;
  plannedTotal: number;
  observedTotal: number;
  workDelta: number;
  waitDelta: number;
  totalDelta: number;
  relativeDeltaPercent: number | null;
  largestDelay: StageVariance | null;
  rows: StageVariance[];
};

const safeDuration = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1_000_000;
export const percentDifference = (before: number, after: number): number | null =>
  before > 0 && Number.isFinite(before) && Number.isFinite(after) ? (after - before) / before * 100 : null;

/** One row per stage in process order; observed rows must match every stage id exactly. */
export function comparePlanToObserved(
  planned: ReadonlyArray<ProcessStep>,
  observed: ReadonlyArray<ProcessStep>,
  caseCount: number,
): PlanActualComparison | null {
  if (!Number.isSafeInteger(caseCount) || caseCount < 1 ||
      planned.length < 1 || planned.length > 150 || observed.length !== planned.length) return null;
  for (const step of [...planned, ...observed]) {
    if (!step || typeof step.id !== "string" || !step.id ||
        typeof step.name !== "string" || !step.name.trim() ||
        !safeDuration(step.workMinutes) || !safeDuration(step.waitMinutes)) return null;
  }
  const ids = new Set(planned.map(s => s.id));
  const observedIds = new Set(observed.map(s => s.id));
  if (ids.size !== planned.length || observedIds.size !== observed.length ||
      [...ids].some(id => !observedIds.has(id))) return null;
  const byId = new Map(observed.map(s => [s.id, s]));
  const rows = planned.map((p): StageVariance => {
    const actual = byId.get(p.id)!;
    const plannedTotal = p.workMinutes + p.waitMinutes;
    const observedTotal = actual.workMinutes + actual.waitMinutes;
    return {
      id: p.id, name: p.name,
      plannedWork: p.workMinutes, observedWork: actual.workMinutes,
      plannedWait: p.waitMinutes, observedWait: actual.waitMinutes,
      plannedTotal, observedTotal,
      workDelta: actual.workMinutes - p.workMinutes,
      waitDelta: actual.waitMinutes - p.waitMinutes,
      totalDelta: observedTotal - plannedTotal,
      relativeDeltaPercent: percentDifference(plannedTotal, observedTotal),
    };
  });
  const sum = (field: keyof StageVariance) => rows.reduce((n, row) => n + (row[field] as number), 0);
  const plannedWork = sum("plannedWork");
  const observedWork = sum("observedWork");
  const plannedWait = sum("plannedWait");
  const observedWait = sum("observedWait");
  const plannedTotal = plannedWork + plannedWait;
  const observedTotal = observedWork + observedWait;
  const largestDelay = [...rows].sort((a, b) => b.totalDelta - a.totalDelta)[0];
  return {
    caseCount, stageCount: rows.length,
    plannedWork, observedWork, plannedWait, observedWait,
    plannedTotal, observedTotal,
    workDelta: observedWork - plannedWork,
    waitDelta: observedWait - plannedWait,
    totalDelta: observedTotal - plannedTotal,
    relativeDeltaPercent: percentDifference(plannedTotal, observedTotal),
    largestDelay: largestDelay && largestDelay.totalDelta > 0 ? largestDelay : null,
    rows,
  };
}
