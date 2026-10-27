import type { SupabaseClient } from "@supabase/supabase-js";
import type { ProcessStep } from "@/types/process";

export type EditRole = "owner" | "viewer" | "editor";
export type EditTarget = { ownerId: string; processId: string; name: string; role: EditRole };
export type EditDocument = EditTarget & {
  description: string;
  revision: number;
  steps: ProcessStep[];
};
export type AccessRow = { owner_id: string; process_id: string; member_id: string; access_role: "viewer" | "editor" };
export type EditLogRow = { revision: number; actor_id: string; changed_at: string };

export async function requireUser(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("Войдите через /login.");
  return data.user.id;
}

export async function getEditTargets(client: SupabaseClient): Promise<EditTarget[]> {
  const uid = await requireUser(client);
  const { data: owned, error: oError } = await client.from("processes")
    .select("owner_id,id,name").eq("owner_id", uid).order("name").limit(100);
  if (oError) throw oError;
  const { data: memberships, error: mError } = await client.from("process_access")
    .select("owner_id,process_id,member_id,access_role").eq("member_id", uid).limit(100);
  if (mError) throw mError;
  const result: EditTarget[] = (owned ?? []).map(p => ({
    ownerId: p.owner_id, processId: p.id, name: p.name, role: "owner" as const,
  }));
  for (const m of (memberships ?? []) as AccessRow[]) {
    const { data, error } = await client.from("processes").select("name")
      .eq("owner_id", m.owner_id).eq("id", m.process_id).maybeSingle();
    if (error) throw error;
    if (data) result.push({ ownerId: m.owner_id, processId: m.process_id,
      name: data.name, role: m.access_role });
  }
  return result;
}

export async function getEditDocument(client: SupabaseClient, target: EditTarget): Promise<EditDocument> {
  await requireUser(client);
  const { data: p, error: pError } = await client.from("processes")
    .select("name,description,revision")
    .eq("owner_id", target.ownerId).eq("id", target.processId).maybeSingle();
  if (pError) throw pError;
  if (!p) throw new Error("Процесс недоступен. Обновите список прав.");
  const { data: steps, error: sError } = await client.from("process_steps")
    .select("id,name,position,work_minutes,wait_minutes")
    .eq("owner_id", target.ownerId).eq("process_id", target.processId)
    .order("position", { ascending: true });
  if (sError) throw sError;
  return {
    ...target, name: p.name, description: p.description ?? "", revision: Number(p.revision),
    steps: (steps ?? []).map(s => ({ id: s.id, name: s.name,
      workMinutes: Number(s.work_minutes), waitMinutes: Number(s.wait_minutes) })),
  };
}

export async function listMembers(client: SupabaseClient, target: EditTarget): Promise<AccessRow[]> {
  const uid = await requireUser(client);
  if (uid !== target.ownerId) return [];
  const { data, error } = await client.from("process_access")
    .select("owner_id,process_id,member_id,access_role")
    .eq("owner_id", target.ownerId).eq("process_id", target.processId);
  if (error) throw error;
  return (data ?? []) as AccessRow[];
}

export async function setMemberRole(client: SupabaseClient, target: EditTarget,
  memberId: string, role: "viewer" | "editor"): Promise<void> {
  const uid = await requireUser(client);
  if (uid !== target.ownerId) throw new Error("Только владелец назначает редакторов.");
  const { data, error } = await client.from("process_access")
    .update({ access_role: role })
    .eq("owner_id", target.ownerId).eq("process_id", target.processId)
    .eq("member_id", memberId).select("member_id");
  if (error) throw error;
  if (!data?.length) throw new Error("Участник не найден или права не изменены.");
}

export function validateEdit(doc: EditDocument): string | null {
  if (!doc.name.trim() || doc.name.trim().length > 100) return "Название: 1–100 символов.";
  if (doc.description.length > 1000) return "Описание: максимум 1000 символов.";
  if (doc.steps.length < 1 || doc.steps.length > 150) return "Должно быть от 1 до 150 этапов.";
  const ids = new Set<string>();
  for (const step of doc.steps) {
    if (!step.id.trim() || step.id.length > 120 || ids.has(step.id)) return "Неверный или повторяющийся ID этапа.";
    ids.add(step.id);
    if (!step.name.trim() || step.name.length > 200) return "Название этапа: 1–200 символов.";
    if (![step.workMinutes, step.waitMinutes].every(n => Number.isFinite(n) && n >= 0 && n <= 100000))
      return "Время должно быть числом от 0 до 100000.";
  }
  return null;
}

export async function saveTeamDocument(client: SupabaseClient, doc: EditDocument): Promise<number> {
  await requireUser(client);
  const problem = validateEdit(doc);
  if (problem) throw new Error(problem);
  const { data, error } = await client.rpc("fx_team_save_v13", {
    p_owner_id: doc.ownerId, p_process_id: doc.processId,
    p_expected_revision: doc.revision, p_name: doc.name.trim(),
    p_description: doc.description, p_steps: doc.steps,
  });
  if (error) {
    if (error.message.includes("FX_VERSION_CONFLICT"))
      throw new Error("КОНФЛИКТ ВЕРСИЙ: коллега сохранил новую версию. Скопируйте свои изменения, затем обновите из базы. Мы не перезаписали их работу.");
    if (error.message.includes("FX_EDIT_PERMISSION_DENIED"))
      throw new Error("ДОСТУП ЗАПРЕЩЁН: нет роли редактора или доступ отозван.");
    throw new Error(error.message);
  }
  const revision = Number(data);
  if (!Number.isSafeInteger(revision)) throw new Error("Сохранение не подтверждено корректной версией.");
  return revision;
}

export async function listEditLog(client: SupabaseClient, target: EditTarget): Promise<EditLogRow[]> {
  await requireUser(client);
  const { data, error } = await client.from("process_edit_log")
    .select("revision,actor_id,changed_at")
    .eq("owner_id", target.ownerId).eq("process_id", target.processId)
    .order("revision", { ascending: false }).limit(15);
  if (error) throw error;
  return (data ?? []).map(x => ({ ...x, revision: Number(x.revision) }));
}
