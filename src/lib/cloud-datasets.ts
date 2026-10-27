import type { SupabaseClient } from "@supabase/supabase-js";
import type { BusinessProcess } from "@/types/process";
import {
  type EventDataset,
  type EventRecord,
  MAX_EVENT_ROWS,
  stepSignature,
  summarizeEvents,
} from "@/lib/event-analysis";

type DatasetRow = {
  owner_id: string;
  process_id: string;
  file_name: string;
  imported_at: string;
  step_signature: string;
  case_count: number;
  entries: unknown;
};

async function currentUser(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("Сначала войдите через /login.");
  return data.user.id;
}

function isEvent(value: unknown): value is EventRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Partial<EventRecord>;
  return (
    typeof row.caseId === "string" && row.caseId.length > 0 && row.caseId.length <= 60 &&
    typeof row.stepId === "string" &&
    typeof row.stepName === "string" &&
    typeof row.arrivedAt === "string" &&
    typeof row.startedAt === "string" &&
    typeof row.finishedAt === "string" &&
    typeof row.workMinutes === "number" && Number.isFinite(row.workMinutes) && row.workMinutes >= 0 &&
    typeof row.waitMinutes === "number" && Number.isFinite(row.waitMinutes) && row.waitMinutes >= 0
  );
}

function validateRow(row: DatasetRow): EventDataset {
  if (
    !row || typeof row.process_id !== "string" || typeof row.file_name !== "string" ||
    typeof row.step_signature !== "string" || typeof row.imported_at !== "string" ||
    !Array.isArray(row.entries) || row.entries.length > MAX_EVENT_ROWS ||
    !row.entries.every(isEvent) || !Number.isSafeInteger(row.case_count)
  ) throw new Error("Сохранённый журнал повреждён или имеет неверный формат.");
  const cases = new Set(row.entries.map((e: EventRecord) => e.caseId)).size;
  if (cases !== row.case_count) throw new Error("Неверное количество заявок в сохранённом журнале.");
  return {
    processId: row.process_id,
    fileName: row.file_name,
    importedAt: row.imported_at,
    stepSignature: row.step_signature,
    entries: row.entries as EventRecord[],
  };
}

export function datasetCompatible(process: BusinessProcess, dataset: EventDataset): boolean {
  if (process.id !== dataset.processId || dataset.stepSignature !== stepSignature(process.steps)) return false;
  const summary = summarizeEvents(process.steps, dataset.entries);
  return Boolean(summary && summary.caseCount === new Set(dataset.entries.map(e => e.caseId)).size);
}

export async function loadCloudDataset(client: SupabaseClient, processId: string): Promise<EventDataset | null> {
  const ownerId = await currentUser(client);
  const { data, error } = await client.from("process_event_datasets")
    .select("owner_id,process_id,file_name,step_signature,imported_at,case_count,entries")
    .eq("owner_id", ownerId).eq("process_id", processId).maybeSingle();
  if (error) throw new Error(`Журнал PostgreSQL: ${error.message}`);
  return data ? validateRow(data as DatasetRow) : null;
}

export async function saveCloudDataset(client: SupabaseClient, process: BusinessProcess, dataset: EventDataset): Promise<void> {
  const ownerId = await currentUser(client);
  if (dataset.processId !== process.id || !datasetCompatible(process, dataset)) {
    throw new Error("CSV не соответствует выбранному процессу или его этапам.");
  }
  if (dataset.entries.length < 1 || dataset.entries.length > MAX_EVENT_ROWS) throw new Error("Неверное количество строк.");
  if (!dataset.fileName || dataset.fileName.length > 255) throw new Error("Слишком длинное имя файла.");
  const caseCount = new Set(dataset.entries.map((e) => e.caseId)).size;
  const { error } = await client.from("process_event_datasets").upsert({
    owner_id: ownerId,
    process_id: process.id,
    file_name: dataset.fileName,
    step_signature: dataset.stepSignature,
    imported_at: new Date().toISOString(),
    case_count: caseCount,
    entries: dataset.entries,
  }, { onConflict: "owner_id,process_id" });
  if (error) throw new Error(error.message);
  const saved = await loadCloudDataset(client, process.id);
  if (!saved || saved.entries.length !== dataset.entries.length || !datasetCompatible(process, saved)) {
    throw new Error("Запись не удалось подтвердить. Проверьте PostgreSQL перед повтором импорта.");
  }
}

export async function deleteCloudDataset(client: SupabaseClient, processId: string): Promise<void> {
  const ownerId = await currentUser(client);
  const { error } = await client.from("process_event_datasets")
    .delete().eq("owner_id", ownerId).eq("process_id", processId);
  if (error) throw new Error(error.message);
}
