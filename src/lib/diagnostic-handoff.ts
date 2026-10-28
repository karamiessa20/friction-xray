/**
 * Friction X-Ray v1.8: short-lived, single-tab diagnostic -> scenario handoff.
 * Demo can pass synthetic stages. Cloud passes only a process ID, never stages.
 * The receiving page must re-authenticate and re-read cloud data via RLS.
 */
const STORAGE_KEY = "friction-xray:diagnostic-scenario:v1";
const MAX_AGE_MS = 5 * 60 * 1000;

export type HandoffStage = {
  id: string;
  name: string;
  workMinutes: number;
  waitMinutes: number;
};

export type HandoffDraft =
  | { source: "demo"; processName: string; stages: HandoffStage[]; stageId: string; reductionPercent: number }
  | { source: "cloud"; processId: string; stageId: string; reductionPercent: number };

export type ScenarioHandoff = HandoffDraft & { version: 1; createdAt: number };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validText(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= limit && value.trim().length > 0;
}

function validStage(value: unknown): value is HandoffStage {
  return isRecord(value) && validText(value.id, 128) && validText(value.name, 160) &&
    typeof value.workMinutes === "number" && Number.isFinite(value.workMinutes) &&
    typeof value.waitMinutes === "number" && Number.isFinite(value.waitMinutes) &&
    value.workMinutes >= 0 && value.waitMinutes >= 0 &&
    value.workMinutes <= 1_000_000 && value.waitMinutes <= 1_000_000;
}

export function validateHandoff(value: unknown, now = Date.now()): ScenarioHandoff | null {
  if (!isRecord(value) || value.version !== 1 ||
      typeof value.createdAt !== "number" || !Number.isFinite(value.createdAt) ||
      value.createdAt > now + 30_000 || now - value.createdAt > MAX_AGE_MS ||
      typeof value.reductionPercent !== "number" || !Number.isInteger(value.reductionPercent) ||
      value.reductionPercent < 0 || value.reductionPercent > 100 ||
      !validText(value.stageId, 128)) return null;

  if (value.source === "cloud") {
    if (!validText(value.processId, 128)) return null;
    // Reject accidental inclusion of cloud stage data in session storage.
    if ("stages" in value || "processName" in value) return null;
    return {
      version: 1, createdAt: value.createdAt,
      source: "cloud", processId: value.processId,
      stageId: value.stageId, reductionPercent: value.reductionPercent,
    };
  }

  if (value.source === "demo") {
    if (!validText(value.processName, 160) || !Array.isArray(value.stages) ||
        value.stages.length < 1 || value.stages.length > 8 ||
        !value.stages.every(validStage)) return null;
    const ids = value.stages.map((s: HandoffStage) => s.id);
    if (new Set(ids).size !== ids.length || !ids.includes(value.stageId)) return null;
    return {
      version: 1, createdAt: value.createdAt,
      source: "demo", processName: value.processName,
      stages: value.stages.map((s: HandoffStage) => ({
        id: s.id, name: s.name, workMinutes: s.workMinutes, waitMinutes: s.waitMinutes,
      })),
      stageId: value.stageId, reductionPercent: value.reductionPercent,
    };
  }
  return null;
}

export function buildHandoff(draft: HandoffDraft, now = Date.now()): ScenarioHandoff {
  const candidate = validateHandoff({ ...draft, version: 1, createdAt: now }, now);
  if (!candidate) throw new Error("Данные передачи некорректны. Проверьте выбранный этап.");
  return candidate;
}

export function saveScenarioHandoff(draft: HandoffDraft): void {
  // Browsers may block sessionStorage; caller displays the failure to the user.
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(buildHandoff(draft)));
}

export function takeScenarioHandoff(): ScenarioHandoff | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    // Single use: remove before parsing, including when the payload has expired.
    window.sessionStorage.removeItem(STORAGE_KEY);
    if (!raw || raw.length > 12_000) return null;
    return validateHandoff(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}
