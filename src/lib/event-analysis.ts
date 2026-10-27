import type { ProcessStep } from "@/types/process";

export const MAX_CSV_BYTES = 300_000;
export const MAX_EVENT_ROWS = 1200;

export type EventRecord = {
  caseId: string;
  stepId: string;
  stepName: string;
  arrivedAt: string;
  startedAt: string;
  finishedAt: string;
  workMinutes: number;
  waitMinutes: number;
};

export type EventDataset = {
  processId: string;
  stepSignature: string;
  fileName: string;
  importedAt: string;
  entries: EventRecord[];
};

export type CsvParseResult =
  | { ok: true; events: EventRecord[]; caseCount: number }
  | { ok: false; errors: string[] };

type CsvRow = { line: number; fields: string[] };

// Signature of the stage layout when the CSV was imported.
// If someone edits stages later, old event data is shown as stale, never as current measurements.
export function stepSignature(steps: ProcessStep[]): string {
  return JSON.stringify(steps.map((s) => [s.id, s.name]));
}

function tokenizeCsv(text: string, delimiter: "," | ";"): CsvRow[] {
  const rows: CsvRow[] = [];
  let fields: string[] = [];
  let current = "";
  let quoted = false;
  let closed = false;
  let line = 1;
  let rowLine = 1;
  const input = text.replace(/^\uFEFF/, "");

  const endField = () => {
    fields.push(current.trim());
    current = "";
    closed = false;
  };
  const endRow = () => {
    endField();
    if (fields.some((item) => item.length > 0)) rows.push({ line: rowLine, fields });
    fields = [];
    rowLine = line + 1;
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
        closed = true;
      } else {
        current += ch;
        if (ch === "\n") line++;
      }
      continue;
    }
    if (ch === '"' && !closed && current.length === 0) {
      quoted = true;
      continue;
    }
    if (ch === delimiter) {
      endField();
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      endRow();
      line++;
      continue;
    }
    if (closed && ch !== " " && ch !== "\t") {
      throw new Error(`Строка ${line}: символ после закрывающей кавычки.`);
    }
    if (ch === '"' && current.length > 0) {
      throw new Error(`Строка ${line}: кавычка внутри неэкранированного поля.`);
    }
    current += ch;
    if (current.length > 1000) {
      throw new Error(`Строка ${line}: слишком длинное значение.`);
    }
  }
  if (quoted) throw new Error("CSV: незакрытая кавычка.");
  if (current.length > 0 || fields.length > 0 || closed) endRow();
  return rows;
}

function dateMs(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText ?? "0");
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return null;
  const ms = Date.UTC(year, month - 1, day, hour, minute, second);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) return null;
  return ms;
}

type ParsedRow = {
  line: number;
  caseId: string;
  step: ProcessStep;
  arrivedAt: string;
  startedAt: string;
  finishedAt: string;
  arrivalMs: number;
  startMs: number;
  finishMs: number;
};

export function analyzeCsv(text: string, steps: ProcessStep[]): CsvParseResult {
  const errors: string[] = [];
  if (new TextEncoder().encode(text).length > MAX_CSV_BYTES) {
    return { ok: false, errors: [`CSV превышает лимит ${MAX_CSV_BYTES / 1000} КБ.`] };
  }
  if (!steps.length) return { ok: false, errors: ["В выбранном процессе пока нет этапов."] };
  const normalizedNames = steps.map((step) => step.name.trim());
  if (normalizedNames.some((name) => !name) || new Set(normalizedNames).size !== steps.length) {
    return { ok: false, errors: ["Названия этапов должны быть непустыми и уникальными. Исправьте их в конструкторе."] };
  }
  const delimiter: "," | ";" = (text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0].match(/;/g)?.length ?? 0) > (text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  let rows: CsvRow[];
  try {
    rows = tokenizeCsv(text, delimiter);
  } catch (error) {
    return { ok: false, errors: [error instanceof Error ? error.message : "Ошибка чтения CSV"] };
  }
  if (rows.length < 2) return { ok: false, errors: ["CSV пуст: необходим заголовок и минимум одна строка данных."] };
  if (rows.length - 1 > MAX_EVENT_ROWS) return { ok: false, errors: [`Максимум ${MAX_EVENT_ROWS} строк данных за один импорт.`] };
  const header = rows[0].fields.map((x) => x.toLowerCase().trim());
  const expected = ["case_id", "arrived_at", "step_name", "started_at", "finished_at"];
  if (header.length !== expected.length || header.some((column, index) => column !== expected[index])) {
    return { ok: false, errors: [`Неверные заголовки. Ожидается: ${expected.join(delimiter)}`] };
  }
  const stepByName = new Map(steps.map((step) => [step.name.trim(), step]));
  const grouped = new Map<string, ParsedRow[]>();
  for (const row of rows.slice(1)) {
    if (row.fields.length !== 5) {
      errors.push(`Строка ${row.line}: ожидается 5 столбцов, найдено ${row.fields.length}.`);
      continue;
    }
    const [caseId, arrivedAt, stepName, startedAt, finishedAt] = row.fields;
    if (!caseId || caseId.length > 60) {
      errors.push(`Строка ${row.line}: некорректный case_id (1–60 символов).`);
      continue;
    }
    const step = stepByName.get(stepName);
    if (!step) {
      errors.push(`Строка ${row.line}: неизвестный этап «${stepName}». Название должно совпадать с конструктором.`);
      continue;
    }
    const arrivalMs = dateMs(arrivedAt);
    const startMs = dateMs(startedAt);
    const finishMs = dateMs(finishedAt);
    if (arrivalMs === null || startMs === null || finishMs === null) {
      errors.push(`Строка ${row.line}: неверная дата. Формат: 2026-10-20T09:00:00, без часового пояса.`);
      continue;
    }
    if (startMs > finishMs) {
      errors.push(`Строка ${row.line}: окончание работы раньше её начала.`);
      continue;
    }
    const parsed: ParsedRow = { line: row.line, caseId, step, arrivedAt, startedAt, finishedAt, arrivalMs, startMs, finishMs };
    grouped.set(caseId, [...(grouped.get(caseId) ?? []), parsed]);
  }
  const events: EventRecord[] = [];
  for (const [caseId, caseRows] of grouped.entries()) {
    const first = caseRows[0];
    if (caseRows.length !== steps.length) {
      errors.push(`Заявка «${caseId}»: найдено ${caseRows.length} строк; требуется ${steps.length} (по одной на этап).`);
      continue;
    }
    if (new Set(caseRows.map((row) => row.step.id)).size !== steps.length) {
      errors.push(`Заявка «${caseId}»: повторяющийся или отсутствующий этап.`);
      continue;
    }
    if (caseRows.some((row) => row.arrivalMs !== first.arrivalMs)) {
      errors.push(`Заявка «${caseId}»: arrived_at должен быть одинаковым в строках одной заявки.`);
      continue;
    }
    const byId = new Map(caseRows.map((row) => [row.step.id, row]));
    let previousFinish = first.arrivalMs;
    const prepared: EventRecord[] = [];
    let valid = true;
    for (const step of steps) {
      const row = byId.get(step.id)!;
      if (row.startMs < previousFinish) {
        errors.push(`Строка ${row.line}, заявка «${caseId}»: начало «${step.name}» раньше завершения предыдущего этапа или получения заявки.`);
        valid = false;
        break;
      }
      prepared.push({
        caseId,
        stepId: step.id,
        stepName: step.name,
        arrivedAt: row.arrivedAt,
        startedAt: row.startedAt,
        finishedAt: row.finishedAt,
        workMinutes: (row.finishMs - row.startMs) / 60_000,
        waitMinutes: (row.startMs - previousFinish) / 60_000,
      });
      previousFinish = row.finishMs;
    }
    if (valid) events.push(...prepared);
  }
  if (!grouped.size && errors.length === 0) errors.push("Нет подходящих записей для анализа.");
  if (errors.length > 0) return { ok: false, errors: errors.slice(0, 30).concat(errors.length > 30 ? [`И ещё ${errors.length - 30} ошибок.`] : []) };
  return { ok: true, events, caseCount: grouped.size };
}

export type StepAverage = ProcessStep;
export type DatasetMetrics = {
  caseCount: number;
  averageCycleMinutes: number;
  averageWorkMinutes: number;
  averageWaitMinutes: number;
  waitingPercentage: number;
  stageAverages: StepAverage[];
};

export function summarizeEvents(steps: ProcessStep[], events: EventRecord[]): DatasetMetrics | null {
  if (!events.length || !steps.length) return null;
  const counts = new Set(events.map((entry) => entry.caseId)).size;
  if (!counts) return null;
  const stageAverages = steps.map((step) => {
    const selected = events.filter((entry) => entry.stepId === step.id);
    return {
      id: step.id,
      name: step.name,
      workMinutes: selected.reduce((sum, entry) => sum + entry.workMinutes, 0) / counts,
      waitMinutes: selected.reduce((sum, entry) => sum + entry.waitMinutes, 0) / counts,
    };
  });
  const averageWorkMinutes = stageAverages.reduce((sum, step) => sum + step.workMinutes, 0);
  const averageWaitMinutes = stageAverages.reduce((sum, step) => sum + step.waitMinutes, 0);
  const averageCycleMinutes = averageWorkMinutes + averageWaitMinutes;
  return {
    caseCount: counts,
    averageCycleMinutes,
    averageWorkMinutes,
    averageWaitMinutes,
    waitingPercentage: averageCycleMinutes > 0 ? (averageWaitMinutes / averageCycleMinutes) * 100 : 0,
    stageAverages,
  };
}

function csvValue(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function isoLocal(ms: number): string {
  return new Date(ms).toISOString().replace(/\.000Z$/, "");
}

export function exampleCsv(steps: ProcessStep[]): string {
  const lines = ["case_id;arrived_at;step_name;started_at;finished_at"];
  const initial = Date.UTC(2026, 9, 20, 9, 0, 0);
  for (let index = 0; index < 3; index++) {
    const arrivalMs = initial + index * 4 * 60 * 60_000;
    let clock = arrivalMs;
    for (const step of steps) {
      clock += Math.round(step.waitMinutes * 60_000);
      const started = clock;
      clock += Math.round(step.workMinutes * 60_000);
      lines.push([csvValue(`DEMO-${index + 1}`), isoLocal(arrivalMs), csvValue(step.name), isoLocal(started), isoLocal(clock)].join(";"));
    }
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
