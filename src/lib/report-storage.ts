import { DEFAULT_ECONOMICS, type EconomicInputs } from "@/lib/economic-analysis";

export const REPORT_STORAGE_KEY = "friction-xray-report-settings-v1";

/** Settings are separate from process and CSV datasets; no existing data is overwritten. */
export type ReportSettings = Record<string, EconomicInputs>;
export type ReportSettingsRead =
  | { status: "ok"; values: ReportSettings }
  | { status: "missing" | "invalid" | "unavailable" };

function isValidInput(value: unknown): value is EconomicInputs {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<EconomicInputs>;
  const values = [item.monthlyCases, item.hourlyRateRub, item.waitReductionPercent,
    item.workReductionPercent, item.realizablePercent, item.monthlyOperatingCostRub, item.oneTimeCostRub];
  return (
    typeof item.stageId === "string" &&
    values.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0) &&
    Number.isSafeInteger(item.monthlyCases) && (item.monthlyCases ?? 0) <= 1_000_000 &&
    (item.hourlyRateRub ?? 0) <= 100_000_000 &&
    (item.monthlyOperatingCostRub ?? 0) <= 1_000_000_000 &&
    (item.oneTimeCostRub ?? 0) <= 1_000_000_000 &&
    (item.waitReductionPercent ?? 0) <= 100 &&
    (item.workReductionPercent ?? 0) <= 100 &&
    (item.realizablePercent ?? 0) <= 100
  );
}

export function readReportSettings(): ReportSettingsRead {
  if (typeof window === "undefined") return { status: "unavailable" };
  let raw: string | null;
  try { raw = window.localStorage.getItem(REPORT_STORAGE_KEY); }
  catch { return { status: "unavailable" }; }
  if (!raw) return { status: "missing" };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { status: "invalid" };
    if (!Object.values(parsed).every(isValidInput)) return { status: "invalid" };
    return { status: "ok", values: parsed as ReportSettings };
  } catch { return { status: "invalid" }; }
}

export function saveReportSettings(processId: string, settings: EconomicInputs): "ok" | "invalid" | "unavailable" | "quota" {
  if (!processId || !isValidInput(settings)) return "invalid";
  const prev = readReportSettings();
  if (prev.status === "invalid") return "invalid";
  if (prev.status === "unavailable") return "unavailable";
  try {
    window.localStorage.setItem(REPORT_STORAGE_KEY,
      JSON.stringify({ ...(prev.status === "ok" ? prev.values : {}), [processId]: settings }));
    return "ok";
  } catch { return "quota"; }
}

export function defaultReportSettings(stageId: string): EconomicInputs {
  return { ...DEFAULT_ECONOMICS, stageId };
}
