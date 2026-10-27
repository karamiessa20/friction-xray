import type { ProcessStep } from "@/types/process";

/**
 * A transparent test fixture: 3 synthetic cases, with 6 EXTRA minutes waiting
 * on the LAST stage. It makes the CSV-vs-estimate comparison visibly different.
 * Never use this file as evidence of actual measured operations.
 */
export function exampleCsvWithDifference(steps: ProcessStep[]): string {
  if (steps.length === 0) throw new Error("Сначала добавьте этапы.");
  const lines = ["case_id;arrived_at;step_name;started_at;finished_at"];
  const csv = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const time = (ms: number) => new Date(ms).toISOString().slice(0, 19);
  const first = Date.UTC(2026, 9, 20, 9, 0, 0);
  for (let caseIndex = 0; caseIndex < 3; caseIndex++) {
    const arrived = first + caseIndex * 4 * 60 * 60_000;
    let clock = arrived;
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const extraWait = i === steps.length - 1 ? 6 : 0;
      clock += Math.round((step.waitMinutes + extraWait) * 60_000);
      const started = clock;
      clock += Math.round(step.workMinutes * 60_000);
      lines.push([csv(`DEMO-VARIANT-${caseIndex + 1}`), time(arrived), csv(step.name), time(started), time(clock)].join(";"));
    }
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
