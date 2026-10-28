/**
 * Friction X-Ray v2.2 — economic scenarios, not verified accounting savings.
 * Only reduced ACTIVE WORK may create monetizable labor capacity in this model.
 * Reduced WAIT is operational cycle-time improvement, never automatically payroll savings.
 */
import type { DecisionBrief } from "@/lib/decision-brief";

export type EconomicAssumptions = {
  monthlyCases: number;
  workReductionPercent: number;
  hourlyLaborCostRub: number;
  realizablePercent: number;
  monthlyOperatingCostRub: number;
  oneTimeImplementationCostRub: number;
};
export type EconomicSensitivityRow = {
  realizablePercent: number;
  estimatedGrossMonthlyRub: number;
  netMonthlyOperatingRub: number;
  paybackMonths: number | null;
};
export type EconomicResult = {
  processName: string;
  origin: "demo" | "cloud";
  basis: "planned" | "observed";
  stageName: string;
  monthlyCases: number;
  waitReductionPercent: number;
  workReductionPercent: number;
  baselineCycleMinutes: number;
  afterCycleMinutes: number;
  waitMinutesSavedPerCase: number;
  workMinutesSavedPerCase: number;
  totalMinutesSavedPerCase: number;
  cycleImprovementPercent: number;
  monthlyCycleHoursSaved: number;
  monthlyWorkCapacityHours: number;
  monthlyMonetizableWorkHours: number;
  estimatedGrossMonthlyRub: number;
  monthlyOperatingCostRub: number;
  netMonthlyOperatingRub: number;
  oneTimeImplementationCostRub: number;
  firstMonthNetRub: number;
  annualGrossRub: number;
  annualTotalCostsRub: number;
  annualNetRub: number;
  annualRoiPercent: number | null;
  paybackMonths: number | null;
  hourlyLaborCostRub: number;
  realizablePercent: number;
  sensitivity: EconomicSensitivityRow[];
};

const finiteRange = (value: number, min: number, max: number): boolean =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const percent = (value: number) => finiteRange(value, 0, 100);
const roundRub = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;
function payback(upfront: number, monthlyContribution: number): number | null {
  return monthlyContribution > 0 ? upfront / monthlyContribution : null;
}

/** Returns null for invalid or unrealistic inputs, preventing NaN/Infinity from entering a report. */
export function calculateEconomicImpact(brief: DecisionBrief, input: EconomicAssumptions): EconomicResult | null {
  if (!brief?.analysis || !brief?.selected || !brief?.scenario || !input ||
    !Number.isSafeInteger(input.monthlyCases) || !finiteRange(input.monthlyCases, 1, 1_000_000) ||
    !percent(input.workReductionPercent) || !percent(input.realizablePercent) ||
    !finiteRange(input.hourlyLaborCostRub, 0, 1_000_000) ||
    !finiteRange(input.monthlyOperatingCostRub, 0, 1_000_000_000) ||
    !finiteRange(input.oneTimeImplementationCostRub, 0, 1_000_000_000) ||
    !percent(brief.scenario.reductionPercent) ||
    !finiteRange(brief.selected.waitMinutes, 0, 1_000_000) ||
    !finiteRange(brief.selected.workMinutes, 0, 1_000_000) ||
    !finiteRange(brief.analysis.baselineCycleMinutes, 0, 150_000_000)) return null;

  const waitSaved = brief.selected.waitMinutes * brief.scenario.reductionPercent / 100;
  const workSaved = brief.selected.workMinutes * input.workReductionPercent / 100;
  const perCase = waitSaved + workSaved;
  const before = brief.analysis.baselineCycleMinutes;
  const monthlyWorkCapacityHours = workSaved * input.monthlyCases / 60;
  const monthlyCycleHoursSaved = perCase * input.monthlyCases / 60;
  const monthlyMonetizableWorkHours = monthlyWorkCapacityHours * input.realizablePercent / 100;
  const estimatedGrossMonthlyRub = roundRub(monthlyMonetizableWorkHours * input.hourlyLaborCostRub);
  const netMonthlyOperatingRub = roundRub(estimatedGrossMonthlyRub - input.monthlyOperatingCostRub);
  const annualGrossRub = estimatedGrossMonthlyRub * 12;
  const annualTotalCostsRub = input.oneTimeImplementationCostRub + input.monthlyOperatingCostRub * 12;
  const annualNetRub = annualGrossRub - annualTotalCostsRub;
  const annualRoiPercent = annualTotalCostsRub > 0 ? annualNetRub / annualTotalCostsRub * 100 : null;
  const sensitivity = [0, 25, 50, 75, 100].map(realizablePercent => {
    const gross = roundRub(monthlyWorkCapacityHours * realizablePercent / 100 * input.hourlyLaborCostRub);
    const monthly = roundRub(gross - input.monthlyOperatingCostRub);
    return { realizablePercent, estimatedGrossMonthlyRub: gross, netMonthlyOperatingRub: monthly, paybackMonths: payback(input.oneTimeImplementationCostRub, monthly) };
  });
  const result: EconomicResult = {
    processName: brief.evidence.processName,
    origin: brief.evidence.origin,
    basis: brief.baseline,
    stageName: brief.selected.name,
    monthlyCases: input.monthlyCases,
    waitReductionPercent: brief.scenario.reductionPercent,
    workReductionPercent: input.workReductionPercent,
    baselineCycleMinutes: before,
    afterCycleMinutes: Math.max(0, before - perCase),
    waitMinutesSavedPerCase: waitSaved,
    workMinutesSavedPerCase: workSaved,
    totalMinutesSavedPerCase: perCase,
    cycleImprovementPercent: before > 0 ? perCase / before * 100 : 0,
    monthlyCycleHoursSaved,
    monthlyWorkCapacityHours,
    monthlyMonetizableWorkHours,
    estimatedGrossMonthlyRub,
    monthlyOperatingCostRub: input.monthlyOperatingCostRub,
    netMonthlyOperatingRub,
    oneTimeImplementationCostRub: input.oneTimeImplementationCostRub,
    firstMonthNetRub: netMonthlyOperatingRub - input.oneTimeImplementationCostRub,
    annualGrossRub,
    annualTotalCostsRub,
    annualNetRub,
    annualRoiPercent,
    paybackMonths: payback(input.oneTimeImplementationCostRub, netMonthlyOperatingRub),
    hourlyLaborCostRub: input.hourlyLaborCostRub,
    realizablePercent: input.realizablePercent,
    sensitivity,
  };
  if (!Object.values(result).filter(v => typeof v === "number").every(Number.isFinite)) return null;
  return result;
}

/** Fully disclosed *synthetic* teaching assumptions, not values from a real organization. */
export const ECONOMIC_DEMO_ASSUMPTIONS: EconomicAssumptions = {
  monthlyCases: 100,
  workReductionPercent: 20,
  hourlyLaborCostRub: 600,
  realizablePercent: 75,
  monthlyOperatingCostRub: 400,
  oneTimeImplementationCostRub: 3000,
};
