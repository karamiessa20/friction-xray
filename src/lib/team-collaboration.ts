import type { SupabaseClient } from "@supabase/supabase-js";
import type { BusinessProcess, ProcessStep } from "@/types/process";

export type TeamAccess = {
  owner_id: string;
  process_id: string;
  member_id: string;
  created_at: string;
};
export type TeamComment = {
  id: string;
  owner_id: string;
  process_id: string;
  author_id: string;
  body: string;
  created_at: string;
};
export type SharedProcess = { ownerId: string; process: BusinessProcess };

const UID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function currentId(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("Войдите в /login.");
  return data.user.id;
}

export async function getMyUid(client: SupabaseClient): Promise<string> {
  return currentId(client);
}

export async function listOutgoingShares(client: SupabaseClient): Promise<TeamAccess[]> {
  const uid = await currentId(client);
  const { data, error } = await client.from("process_access")
    .select("owner_id,process_id,member_id,created_at")
    .eq("owner_id", uid).order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  return (data ?? []) as TeamAccess[];
}

export async function addShare(client: SupabaseClient, processId: string, memberId: string): Promise<void> {
  const uid = await currentId(client);
  const member = memberId.trim().toLowerCase();
  if (!UID.test(member)) throw new Error("Введите действительный UUID коллеги из страницы /team.");
  if (uid.toLowerCase() === member) throw new Error("Нельзя добавить самого себя.");
  const { data: own, error: readError } = await client.from("processes")
    .select("id").eq("owner_id", uid).eq("id", processId).maybeSingle();
  if (readError) throw readError;
  if (!own) throw new Error("Можно делиться только собственным процессом.");
  const { error } = await client.from("process_access")
    .insert({ owner_id: uid, process_id: processId, member_id: member });
  if (error) throw new Error(`Не удалось предоставить доступ: ${error.message}`);
}

export async function revokeShare(client: SupabaseClient, processId: string, memberId: string): Promise<void> {
  const uid = await currentId(client);
  const { data, error } = await client.from("process_access")
    .delete().eq("owner_id", uid).eq("process_id", processId).eq("member_id", memberId)
    .select("member_id");
  if (error) throw error;
  if (!data?.length) throw new Error("Не удалось подтвердить отзыв доступа.");
}

export async function listSharedWithMe(client: SupabaseClient): Promise<SharedProcess[]> {
  const uid = await currentId(client);
  const { data: accesses, error } = await client.from("process_access")
    .select("owner_id,process_id,member_id,created_at").eq("member_id", uid).limit(50);
  if (error) throw error;
  const results: SharedProcess[] = [];
  for (const access of (accesses ?? []) as TeamAccess[]) {
    const { data: parent, error: pError } = await client.from("processes")
      .select("id,name,description,is_demo,created_at")
      .eq("owner_id", access.owner_id).eq("id", access.process_id).maybeSingle();
    if (pError) throw pError;
    if (!parent) continue;
    const { data: stages, error: sError } = await client.from("process_steps")
      .select("id,position,name,work_minutes,wait_minutes")
      .eq("owner_id", access.owner_id).eq("process_id", access.process_id)
      .order("position", { ascending: true });
    if (sError) throw sError;
    results.push({ownerId: access.owner_id, process: {
      id: parent.id, name: parent.name, description: parent.description ?? "",
      isDemo: Boolean(parent.is_demo), createdAt: parent.created_at,
      steps: (stages ?? []).map((s): ProcessStep => ({
        id: s.id, name: s.name, workMinutes: Number(s.work_minutes), waitMinutes: Number(s.wait_minutes),
      })),
    }});
  }
  return results;
}

export async function listTeamComments(client: SupabaseClient, ownerId: string, processId: string): Promise<TeamComment[]> {
  await currentId(client);
  const { data, error } = await client.from("process_comments")
    .select("id,owner_id,process_id,author_id,body,created_at")
    .eq("owner_id", ownerId).eq("process_id", processId)
    .order("created_at", { ascending: false }).limit(60);
  if (error) throw error;
  return (data ?? []) as TeamComment[];
}

export async function addTeamComment(client: SupabaseClient, ownerId: string, processId: string, body: string): Promise<void> {
  const authorId = await currentId(client);
  const text = body.trim();
  if (!text || text.length > 1000) throw new Error("Комментарий должен содержать от 1 до 1000 символов.");
  const { error } = await client.from("process_comments")
    .insert({ owner_id: ownerId, process_id: processId, author_id: authorId, body: text });
  if (error) throw error;
}
