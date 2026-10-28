/**
 * Friction X-Ray v2.0 — read-only explainable decision brief.
 * Plan is an estimate; CSV is a sample of recorded cases; all improvements are hypothetical.
 */
import type { ProcessStep } from "@/types/process";
import { analyzeBottlenecks, type BottleneckDiagnosis, type StageDiagnosis } from "@/lib/bottleneck-analysis";
import { comparePlanToObserved, type PlanActualComparison } from "@/lib/plan-actual";

export type EvidenceSource = "demo" | "cloud";
export type ScenarioBaseline = "planned" | "observed";

export type DecisionEvidence = {
  processName: string;
  origin: EvidenceSource;
  planned: ReadonlyArray<ProcessStep>;
  observed?: ReadonlyArray<ProcessStep>;
  caseCount?: number;
  datasetName?: string;
  importedAt?: string;
};
export type DecisionOptions = {
  baseline: ScenarioBaseline;
  selectedStageId?: string;
  reductionPercent: number;
};
export type DecisionScenario = {
  reductionPercent: number;
  savedMinutes: number;
  afterMinutes: number;
  improvementPercent: number;
};
export type DecisionBrief = {
  evidence: DecisionEvidence;
  baseline: ScenarioBaseline;
  planned: BottleneckDiagnosis;
  observed: BottleneckDiagnosis | null;
  comparison: PlanActualComparison | null;
  analysis: BottleneckDiagnosis;
  selected: StageDiagnosis;
  scenario: DecisionScenario;
  alternatives: DecisionScenario[];
};

function buildScenario(baseMinutes: number, waitMinutes: number, percent: number): DecisionScenario {
  const savedMinutes = waitMinutes * percent / 100;
  return {
    reductionPercent: percent,
    savedMinutes,
    afterMinutes: baseMinutes - savedMinutes,
    improvementPercent: baseMinutes > 0 ? savedMinutes / baseMinutes * 100 : 0,
  };
}

/** Reject inconsistent datasets, zero/negative/NaN percentages, and stale stage IDs. */
export function buildDecisionBrief(evidence: DecisionEvidence, options: DecisionOptions): DecisionBrief | null {
  if (!evidence || typeof evidence.processName !== "string" || !evidence.processName.trim() ||
      !["demo", "cloud"].includes(evidence.origin) ||
      !Number.isFinite(options?.reductionPercent) || options.reductionPercent < 0 || options.reductionPercent > 100 ||
      !["planned", "observed"].includes(options.baseline)) return null;
  const planned = analyzeBottlenecks(evidence.planned, options.reductionPercent);
  if (!planned) return null;
  const hasObserved = evidence.observed !== undefined;
  const comparison = hasObserved && evidence.caseCount !== undefined
    ? comparePlanToObserved(evidence.planned, evidence.observed!, evidence.caseCount)
    : null;
  // Fail closed: incomplete or incompatible CSV evidence must not silently become valid data.
  if (hasObserved && !comparison) return null;
  if (!hasObserved && evidence.caseCount !== undefined) return null;
  const observed = hasObserved ? analyzeBottlenecks(evidence.observed!, options.reductionPercent) : null;
  if (hasObserved && !observed) return null;
  if (options.baseline === "observed" && !observed) return null;
  const analysis = options.baseline === "observed" ? observed! : planned;
  const selected = options.selectedStageId
    ? analysis.ranked.find(row => row.id === options.selectedStageId)
    : (analysis.topBottleneck ?? analysis.ranked[0]);
  if (!selected) return null;
  const base = analysis.baselineCycleMinutes;
  return {
    evidence, baseline: options.baseline, planned, observed, comparison, analysis, selected,
    scenario: buildScenario(base, selected.waitMinutes, options.reductionPercent),
    alternatives: [0, 25, 50, 75, 100].map(percent => buildScenario(base, selected.waitMinutes, percent)),
  };
}

export const DECISION_DEMO: DecisionEvidence = {
  processName: "Обработка студенческой заявки — синтетический пример",
  origin: "demo",
  planned: [
    { id: "decision-demo-1", name: "Получение заявки", workMinutes: 5, waitMinutes: 2 },
    { id: "decision-demo-2", name: "Проверка заявки", workMinutes: 10, waitMinutes: 26 },
  ],
  observed: [
    { id: "decision-demo-1", name: "Получение заявки", workMinutes: 5, waitMinutes: 2 },
    { id: "decision-demo-2", name: "Проверка заявки", workMinutes: 10, waitMinutes: 32 },
  ],
  caseCount: 3,
  datasetName: "СИНТЕТИЧЕСКИЙ CSV — не реальные измерения",
};
