import type { ProcessStep } from "@/types/process";

export type CloudSource = "steps" | "csv";
export type SourceComparison = {
  id: string;
  name: string;
  plannedWork: number;
  csvWork: number;
  plannedWait: number;
  csvWait: number;
  plannedTotal: number;
  csvTotal: number;
  deltaMinutes: number;
};

const PREFIX = "friction-xray-source-preference-v1:";

/** A browser-only preference scoped to the authenticated owner and process. */
export function sourcePreferenceKey(ownerId: string, processId: string): string {
  return `${PREFIX}${ownerId}:${processId}`;
}
export function readCloudSourcePreference(ownerId: string, processId: string): string | null {
  if (!ownerId || !processId || typeof window === "undefined") return null;
  try { return window.localStorage.getItem(sourcePreferenceKey(ownerId, processId)); }
  catch { return null; }
}
export function writeCloudSourcePreference(ownerId: string, processId: string, source: CloudSource): void {
  if (!ownerId || !processId || typeof window === "undefined") return;
  try { window.localStorage.setItem(sourcePreferenceKey(ownerId, processId), source); }
  catch { /* Browser storage may be disabled. The cloud data are still safe. */ }
}

/** Prefer a verified CSV on first visit; remember an explicit selection. */
export function resolveCloudSource(preference: string | null, validCsv: boolean): CloudSource {
  if (!validCsv) return "steps";
  return preference === "steps" ? "steps" : "csv";
}

export function compareSources(planned: ProcessStep[], csv: ProcessStep[]): SourceComparison[] {
  const byId = new Map(csv.map(step => [step.id, step]));
  return planned.map(p => {
    const actual = byId.get(p.id);
    if (!actual) throw new Error(`В журнале CSV отсутствует этап «${p.name}».`);
    const plannedTotal = p.workMinutes + p.waitMinutes;
    const csvTotal = actual.workMinutes + actual.waitMinutes;
    return {
      id: p.id, name: p.name,
      plannedWork: p.workMinutes, csvWork: actual.workMinutes,
      plannedWait: p.waitMinutes, csvWait: actual.waitMinutes,
      plannedTotal, csvTotal, deltaMinutes: csvTotal - plannedTotal,
    };
  });
}
export function sourcesMatch(rows: SourceComparison[]): boolean {
  return rows.every(r => Math.abs(r.csvWork - r.plannedWork) < 0.001 && Math.abs(r.csvWait - r.plannedWait) < 0.001);
}
