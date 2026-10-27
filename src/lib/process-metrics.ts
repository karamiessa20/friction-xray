import type { ProcessStep } from "@/types/process";

export type ProcessMetrics = {
  workMinutes: number;
  waitMinutes: number;
  cycleMinutes: number;
  waitingPercentage: number;
  slowestWaitingStep: ProcessStep | null;
};

/** For sequential workflows: no parallel stages or overlapping event times. */
export function calculateProcessMetrics(steps: ProcessStep[]): ProcessMetrics {
  const workMinutes = steps.reduce((sum, step) => sum + step.workMinutes, 0);
  const waitMinutes = steps.reduce((sum, step) => sum + step.waitMinutes, 0);
  const cycleMinutes = workMinutes + waitMinutes;
  const slowestWaitingStep = steps.length
    ? steps.reduce((highest, step) =>
        step.waitMinutes > highest.waitMinutes ? step : highest,
      )
    : null;

  return {
    workMinutes,
    waitMinutes,
    cycleMinutes,
    waitingPercentage: cycleMinutes > 0 ? (waitMinutes / cycleMinutes) * 100 : 0,
    slowestWaitingStep,
  };
}
