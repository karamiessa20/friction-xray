import type { EventDataset, EventRecord } from "@/lib/event-analysis";

/** Separate key: the Process Builder v0.2/v0.3 localStorage entry is not modified. */
export const EVENT_STORAGE_KEY = "friction-xray-event-data-v1";

export type EventStorageResult =
  | { status: "ok"; datasets: Record<string, EventDataset> }
  | { status: "missing" | "invalid" | "unavailable" };

function isEvent(value: unknown): value is EventRecord {
  if (!value || typeof value !== "object") return false;
  const event = value as Partial<EventRecord>;
  return (
    typeof event.caseId === "string" &&
    typeof event.stepId === "string" &&
    typeof event.stepName === "string" &&
    typeof event.arrivedAt === "string" &&
    typeof event.startedAt === "string" &&
    typeof event.finishedAt === "string" &&
    typeof event.workMinutes === "number" && Number.isFinite(event.workMinutes) && event.workMinutes >= 0 &&
    typeof event.waitMinutes === "number" && Number.isFinite(event.waitMinutes) && event.waitMinutes >= 0
  );
}

function isDataset(value: unknown): value is EventDataset {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<EventDataset>;
  return (
    typeof data.processId === "string" &&
    typeof data.stepSignature === "string" &&
    typeof data.fileName === "string" &&
    typeof data.importedAt === "string" &&
    Array.isArray(data.entries) && data.entries.length <= 1200 && data.entries.every(isEvent)
  );
}

export function readEventDatasets(): EventStorageResult {
  if (typeof window === "undefined") return { status: "unavailable" };
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(EVENT_STORAGE_KEY);
  } catch {
    return { status: "unavailable" };
  }
  if (!raw) return { status: "missing" };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { status: "invalid" };
    const datasets = parsed as Record<string, unknown>;
    if (!Object.entries(datasets).every(([id, data]) => isDataset(data) && data.processId === id)) {
      return { status: "invalid" };
    }
    return { status: "ok", datasets: datasets as Record<string, EventDataset> };
  } catch {
    return { status: "invalid" };
  }
}

export function saveEventDataset(dataset: EventDataset): "ok" | "invalid" | "unavailable" | "quota" {
  if (!isDataset(dataset)) return "invalid";
  const existing = readEventDatasets();
  if (existing.status === "invalid") return "invalid"; // Never overwrite unknown/corrupted user data.
  if (existing.status === "unavailable") return "unavailable";
  const merged = { ...(existing.status === "ok" ? existing.datasets : {}), [dataset.processId]: dataset };
  try {
    window.localStorage.setItem(EVENT_STORAGE_KEY, JSON.stringify(merged));
    return "ok";
  } catch {
    return "quota";
  }
}

export function deleteEventDataset(processId: string): "ok" | "invalid" | "unavailable" | "quota" {
  const existing = readEventDatasets();
  if (existing.status === "invalid") return "invalid";
  if (existing.status === "unavailable") return "unavailable";
  if (existing.status !== "ok" || !(processId in existing.datasets)) return "ok";
  const next = { ...existing.datasets };
  delete next[processId];
  try {
    window.localStorage.setItem(EVENT_STORAGE_KEY, JSON.stringify(next));
    return "ok";
  } catch {
    return "quota";
  }
}
