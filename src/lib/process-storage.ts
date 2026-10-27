import type { BusinessProcess, ProcessStep } from "@/types/process";

/** Keep this key identical to the Process Builder v0.2 key. */
export const PROCESS_STORAGE_KEY = "friction-xray-process-builder-v1";

export type StoredProcessState = {
  processes: BusinessProcess[];
  selectedId: string;
};

export type StorageReadResult =
  | { status: "ok"; data: StoredProcessState }
  | { status: "missing" | "invalid" | "unavailable" };

function validStep(value: unknown): value is ProcessStep {
  if (!value || typeof value !== "object") return false;
  const step = value as Partial<ProcessStep>;
  return (
    typeof step.id === "string" &&
    typeof step.name === "string" &&
    typeof step.workMinutes === "number" &&
    Number.isFinite(step.workMinutes) &&
    step.workMinutes >= 0 &&
    typeof step.waitMinutes === "number" &&
    Number.isFinite(step.waitMinutes) &&
    step.waitMinutes >= 0
  );
}

function validProcess(value: unknown): value is BusinessProcess {
  if (!value || typeof value !== "object") return false;
  const process = value as Partial<BusinessProcess>;
  return (
    typeof process.id === "string" &&
    typeof process.name === "string" &&
    typeof process.description === "string" &&
    typeof process.isDemo === "boolean" &&
    typeof process.createdAt === "string" &&
    Array.isArray(process.steps) &&
    process.steps.every(validStep)
  );
}

/** Read only. In particular, invalid data is never overwritten by defaults. */
export function readProcessStorage(): StorageReadResult {
  if (typeof window === "undefined") return { status: "unavailable" };
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(PROCESS_STORAGE_KEY);
  } catch {
    return { status: "unavailable" };
  }
  if (!raw) return { status: "missing" };
  try {
    const unknownValue: unknown = JSON.parse(raw);
    if (!unknownValue || typeof unknownValue !== "object") {
      return { status: "invalid" };
    }
    const stored = unknownValue as {
      processes?: unknown;
      selectedId?: unknown;
    };
    if (!Array.isArray(stored.processes) || !stored.processes.every(validProcess)) {
      return { status: "invalid" };
    }
    return {
      status: "ok",
      data: {
        processes: stored.processes as BusinessProcess[],
        selectedId: typeof stored.selectedId === "string" ? stored.selectedId : "",
      },
    };
  } catch {
    return { status: "invalid" };
  }
}

/** Changes only the selected process and keeps the latest saved step values. */
export function saveSelectedProcessId(id: string): StoredProcessState | null {
  const read = readProcessStorage();
  if (read.status !== "ok") return null;
  if (!read.data.processes.some((process) => process.id === id)) return null;
  const updated = { ...read.data, selectedId: id };
  try {
    window.localStorage.setItem(PROCESS_STORAGE_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return null;
  }
}
