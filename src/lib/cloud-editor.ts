import type { SupabaseClient } from "@supabase/supabase-js";
import type { BusinessProcess, ProcessStep } from "@/types/process";
import { validateLocalProcess } from "@/lib/cloud-processes";

type DbProcess = {
  id: string;
  name: string;
  description: string;
  is_demo: boolean;
  created_at: string;
};
type DbStep = {
  process_id: string;
  id: string;
  position: number;
  name: string;
  work_minutes: number | string;
  wait_minutes: number | string;
};

async function authenticatedId(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("Сначала войдите через /login.");
  return data.user.id;
}

function convert(parent: DbProcess, steps: DbStep[]): BusinessProcess {
  return {
    id: parent.id,
    name: parent.name,
    description: parent.description ?? "",
    isDemo: parent.is_demo,
    createdAt: parent.created_at,
    steps: steps
      .filter((step) => step.process_id === parent.id)
      .sort((a, b) => a.position - b.position)
      .map((step): ProcessStep => ({
        id: step.id,
        name: step.name,
        workMinutes: Number(step.work_minutes),
        waitMinutes: Number(step.wait_minutes),
      })),
  };
}

/** Read only; RLS is the true access control. */
export async function listCloudProcesses(client: SupabaseClient): Promise<BusinessProcess[]> {
  const ownerId = await authenticatedId(client);
  const { data: parents, error: parentError } = await client
    .from("processes")
    .select("id,name,description,is_demo,created_at")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false })
    .limit(300);
  if (parentError) throw parentError;

  const { data: steps, error: stepError } = await client
    .from("process_steps")
    .select("process_id,id,position,name,work_minutes,wait_minutes")
    .eq("owner_id", ownerId)
    .order("position", { ascending: true })
    .limit(5000);
  if (stepError) throw stepError;

  return ((parents ?? []) as DbProcess[]).map((p) =>
    convert(p, (steps ?? []) as DbStep[]),
  );
}

export async function readCloudProcess(client: SupabaseClient, id: string): Promise<BusinessProcess> {
  const ownerId = await authenticatedId(client);
  const { data: parent, error: pError } = await client
    .from("processes")
    .select("id,name,description,is_demo,created_at")
    .eq("owner_id", ownerId)
    .eq("id", id)
    .maybeSingle();
  if (pError) throw pError;
  if (!parent) throw new Error("Процесс не найден или недоступен.");

  const { data: steps, error: sError } = await client
    .from("process_steps")
    .select("process_id,id,position,name,work_minutes,wait_minutes")
    .eq("owner_id", ownerId)
    .eq("process_id", id)
    .order("position", { ascending: true });
  if (sError) throw sError;
  return convert(parent as DbProcess, (steps ?? []) as DbStep[]);
}

function matches(a: BusinessProcess, b: BusinessProcess): boolean {
  const close = (x: number, y: number) => Math.abs(x - y) < 0.00051;
  return a.id === b.id && a.name.trim() === b.name && a.description.trim() === b.description &&
    a.isDemo === b.isDemo && a.steps.length === b.steps.length &&
    a.steps.every((s, i) => {
      const t = b.steps[i];
      return !!t && s.id === t.id && s.name.trim() === t.name &&
        close(s.workMinutes, t.workMinutes) && close(s.waitMinutes, t.waitMinutes);
    });
}

/**
 * Explicit Save, never automatic. Existing cloud data are not touched until Save.
 * Supabase client requests are NOT a database transaction: partial failures are surfaced.
 */
export async function saveCloudProcess(
  client: SupabaseClient,
  process: BusinessProcess,
  newProcess: boolean,
): Promise<BusinessProcess> {
  const errorText = validateLocalProcess(process);
  if (errorText) throw new Error(errorText);
  if (process.name.trim().length > 100) throw new Error("Название не должно превышать 100 символов.");
  if (process.steps.length > 150) throw new Error("В учебной версии допускается не более 150 этапов.");
  const ownerId = await authenticatedId(client);
  const base = { name: process.name.trim(), description: process.description.trim(), is_demo: process.isDemo };

  if (newProcess) {
    const { error: pError } = await client.from("processes").insert({
      ...base, id: process.id, created_at: process.createdAt,
    });
    if (pError) throw pError;
    if (process.steps.length) {
      const { error: sError } = await client.from("process_steps").insert(
        process.steps.map((s, position) => ({
          owner_id: ownerId,
          process_id: process.id, id: s.id, position,
          name: s.name.trim(), work_minutes: s.workMinutes, wait_minutes: s.waitMinutes,
        })),
      );
      if (sError) {
        const { error: rollbackError } = await client.from("processes")
          .delete().eq("owner_id", ownerId).eq("id", process.id);
        throw new Error(rollbackError
          ? `Этапы не сохранены (${sError.message}). Обратное удаление не удалось (${rollbackError.message}). Проверьте базу.`
          : `Этапы не сохранены: ${sError.message}. Новая запись отменена.`);
      }
    }
  } else {
    // Confirm this exact row is owned by the logged-in user before editing.
    const current = await readCloudProcess(client, process.id);
    const oldIds = new Set(current.steps.map((s) => s.id));
    const wantedIds = new Set(process.steps.map((s) => s.id));
    const removedIds = [...oldIds].filter((id) => !wantedIds.has(id));

    // Add/update before removing obsolete rows. A network failure never silently deletes the draft.
    if (process.steps.length) {
      const { error: upsertError } = await client.from("process_steps").upsert(
        process.steps.map((s, position) => ({
          owner_id: ownerId, process_id: process.id, id: s.id,
          position, name: s.name.trim(),
          work_minutes: s.workMinutes, wait_minutes: s.waitMinutes,
        })),
        { onConflict: "owner_id,process_id,id" },
      );
      if (upsertError) throw new Error(`Этапы не сохранены: ${upsertError.message}`);
    }
    if (removedIds.length) {
      const { error: deleteError } = await client.from("process_steps")
        .delete().eq("owner_id", ownerId).eq("process_id", process.id)
        .in("id", removedIds);
      if (deleteError) throw new Error(`Не удалось удалить старые этапы: ${deleteError.message}`);
    }
    const { error: updateError } = await client.from("processes")
      .update(base).eq("owner_id", ownerId).eq("id", process.id);
    if (updateError) throw updateError;
  }

  const saved = await readCloudProcess(client, process.id);
  if (!matches(process, saved)) {
    throw new Error("Запись могла выполниться частично. Не повторяйте запись вслепую: обновите список и проверьте этапы в Supabase.");
  }
  return saved;
}

export async function deleteCloudProcess(client: SupabaseClient, id: string): Promise<void> {
  const ownerId = await authenticatedId(client);
  const { data, error } = await client.from("processes")
    .delete().eq("owner_id", ownerId).eq("id", id).select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("Удаление не подтверждено: запись не найдена.");
  // process_steps rows are removed by ON DELETE CASCADE.
}
