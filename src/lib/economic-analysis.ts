import type { ProcessStep } from "@/types/process";

/** Values are planning assumptions, not audited realized savings. */
export type EconomicInputs = {
  stageId: string;
  monthlyCases: number;
  hourlyRateRub: number;
  waitReductionPercent: number;
  workReductionPercent: number;
  realizablePercent: number;
  monthlyOperatingCostRub: number;
  oneTimeCostRub: number;
};

export type EconomicResult = {
  baselineWorkMinutes: number;
  baselineWaitMinutes: number;
  baselineCycleMinutes: number;
  optimizedWorkMinutes: number;
  optimizedWaitMinutes: number;
  optimizedCycleMinutes: number;
  savedWaitMinutesPerCase: number;
  savedWorkMinutesPerCase: number;
  savedCycleMinutesPerCase: number;
  reductionPercent: number;
  monthlyWaitingHoursAvoided: number;
  monthlyWorkingHoursFreed: number;
  baselineLaborCostEquivalentRub: number;
  optimizedLaborCostEquivalentRub: number;
  monthlyFreedCapacityValueRub: number;
  estimatedMonthlyCashSavingRub: number;
  estimatedNetMonthlyBenefitRub: number;
  estimatedFirstMonthBalanceRub: number;
  estimatedAnnualBalanceRub: number;
  paybackMonths: number | null;
};

export const DEFAULT_ECONOMICS: Omit<EconomicInputs, "stageId"> = {
  monthlyCases: 100,
  hourlyRateRub: 500,
  waitReductionPercent: 50,
  workReductionPercent: 0,
  realizablePercent: 0,
  monthlyOperatingCostRub: 0,
  oneTimeCostRub: 0,
};

const validNonnegative = (value: number) => Number.isFinite(value) && value >= 0;
const validPercentage = (value: number) => Number.isFinite(value) && value >= 0 && value <= 100;

/** Sequential processes only. Financial savings require a separate realization assumption. */
export function calculateEconomicScenario(
  steps: ProcessStep[],
  input: EconomicInputs,
): EconomicResult | null {
  if (
    !steps.length || !steps.every((s) => validNonnegative(s.workMinutes) && validNonnegative(s.waitMinutes)) ||
    !Number.isSafeInteger(input.monthlyCases) || input.monthlyCases < 0 || input.monthlyCases > 1_000_000 ||
    !validNonnegative(input.hourlyRateRub) || input.hourlyRateRub > 100_000_000 ||
    !validNonnegative(input.monthlyOperatingCostRub) || input.monthlyOperatingCostRub > 1_000_000_000 ||
    !validNonnegative(input.oneTimeCostRub) || input.oneTimeCostRub > 1_000_000_000 ||
    !validPercentage(input.waitReductionPercent) || !validPercentage(input.workReductionPercent) ||
    !validPercentage(input.realizablePercent)
  ) return null;

  const stage = steps.find((s) => s.id === input.stageId);
  if (!stage) return null;

  const baselineWorkMinutes = steps.reduce((total, s) => total + s.workMinutes, 0);
  const baselineWaitMinutes = steps.reduce((total, s) => total + s.waitMinutes, 0);
  const baselineCycleMinutes = baselineWorkMinutes + baselineWaitMinutes;

  const savedWaitMinutesPerCase = stage.waitMinutes * input.waitReductionPercent / 100;
  const savedWorkMinutesPerCase = stage.workMinutes * input.workReductionPercent / 100;
  const optimizedWaitMinutes = Math.max(0, baselineWaitMinutes - savedWaitMinutesPerCase);
  const optimizedWorkMinutes = Math.max(0, baselineWorkMinutes - savedWorkMinutesPerCase);
  const optimizedCycleMinutes = optimizedWorkMinutes + optimizedWaitMinutes;
  const savedCycleMinutesPerCase = savedWorkMinutesPerCase + savedWaitMinutesPerCase;
  const reductionPercent = baselineCycleMinutes > 0 ? savedCycleMinutesPerCase / baselineCycleMinutes * 100 : 0;

  const monthlyWaitingHoursAvoided = savedWaitMinutesPerCase * input.monthlyCases / 60;
  const monthlyWorkingHoursFreed = savedWorkMinutesPerCase * input.monthlyCases / 60;
  const baselineLaborCostEquivalentRub = baselineWorkMinutes * input.monthlyCases / 60 * input.hourlyRateRub;
  const optimizedLaborCostEquivalentRub = optimizedWorkMinutes * input.monthlyCases / 60 * input.hourlyRateRub;
  const monthlyFreedCapacityValueRub = monthlyWorkingHoursFreed * input.hourlyRateRub;
  // Cash effect is conditional; zero by default even if process time decreases.
  const estimatedMonthlyCashSavingRub = monthlyFreedCapacityValueRub * input.realizablePercent / 100;
  const estimatedNetMonthlyBenefitRub = estimatedMonthlyCashSavingRub - input.monthlyOperatingCostRub;
  const estimatedFirstMonthBalanceRub = estimatedNetMonthlyBenefitRub - input.oneTimeCostRub;
  const estimatedAnnualBalanceRub = estimatedNetMonthlyBenefitRub * 12 - input.oneTimeCostRub;
  const paybackMonths = input.oneTimeCostRub > 0 && estimatedNetMonthlyBenefitRub > 0
    ? input.oneTimeCostRub / estimatedNetMonthlyBenefitRub
    : null;

  return {
    baselineWorkMinutes, baselineWaitMinutes, baselineCycleMinutes,
    optimizedWorkMinutes, optimizedWaitMinutes, optimizedCycleMinutes,
    savedWaitMinutesPerCase, savedWorkMinutesPerCase, savedCycleMinutesPerCase, reductionPercent,
    monthlyWaitingHoursAvoided, monthlyWorkingHoursFreed,
    baselineLaborCostEquivalentRub, optimizedLaborCostEquivalentRub,
    monthlyFreedCapacityValueRub, estimatedMonthlyCashSavingRub,
    estimatedNetMonthlyBenefitRub, estimatedFirstMonthBalanceRub,
    estimatedAnnualBalanceRub, paybackMonths,
  };
}
