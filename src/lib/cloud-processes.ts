import type { SupabaseClient } from "@supabase/supabase-js";
import type { BusinessProcess } from "@/types/process";

export type UploadResult =
  | { status: "uploaded"; stepCount: number }
  | { status: "exists"; stepCount: number };

export function validateLocalProcess(process: BusinessProcess): string | null {
  if (!process.id?.trim()) return "Отсутствует ID процесса.";
  if (!process.name?.trim()) return "У процесса отсутствует название.";
  if (!Array.isArray(process.steps)) return "Неверный список этапов.";
  const seen = new Set<string>();
  for (const [index, step] of process.steps.entries()) {
    if (!step.id?.trim() || seen.has(step.id)) return `Неверный или повторяющийся ID этапа ${index + 1}.`;
    seen.add(step.id);
    if (!step.name?.trim()) return `Не указано название этапа ${index + 1}.`;
    if (![step.workMinutes, step.waitMinutes].every(
      (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100000,
    )) return `Недопустимые минуты на этапе ${index + 1}.`;
  }
  return null;
}

/**
 * Non-destructive one-way copy. Never updates or deletes a process already in cloud.
 * On fresh parent insert + failed child insert, attempts to remove its own new parent.
 * Local browser data are never modified.
 */
export async function copyProcessToCloud(
  supabase: SupabaseClient,
  process: BusinessProcess,
): Promise<UploadResult> {
  const validationError = validateLocalProcess(process);
  if (validationError) throw new Error(validationError);

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!userData.user) throw new Error("Сначала войдите в систему через /login.");

  const { data: existing, error: existsError } = await supabase
    .from("processes")
    .select("id")
    .eq("id", process.id)
    .maybeSingle();
  if (existsError) throw existsError;
  if (existing) return { status: "exists", stepCount: process.steps.length };

  // Owner defaults to auth.uid() on PostgreSQL; never trust client-supplied owner IDs.
  const { error: parentError } = await supabase.from("processes").insert({
    id: process.id,
    name: process.name,
    description: process.description,
    is_demo: process.isDemo,
    created_at: process.createdAt,
  });
  if (parentError) throw parentError;

  if (process.steps.length) {
    const { error: stepsError } = await supabase.from("process_steps").insert(
      process.steps.map((step, position) => ({
        process_id: process.id,
        id: step.id,
        position,
        name: step.name,
        work_minutes: step.workMinutes,
        wait_minutes: step.waitMinutes,
      })),
    );
    if (stepsError) {
      const { error: rollbackError } = await supabase.from("processes")
        .delete().eq("id", process.id);
      if (rollbackError) {
        throw new Error(`Этапы не сохранились (${stepsError.message}). Удаление неполной записи не удалось (${rollbackError.message}). Проверьте таблицы Supabase перед повтором.`);
      }
      throw new Error(`Этапы не сохранились: ${stepsError.message}. Новый процесс удалён из облака; локальная копия сохранена.`);
    }
  }

  // Confirm by reading back from the same authenticated user's RLS-protected rows.
  const { data: cloudParent, error: readParentError } = await supabase
    .from("processes").select("id,name,description,is_demo")
    .eq("id", process.id).single();
  if (readParentError || !cloudParent) throw new Error(`Запись могла сохраниться, но чтение процесса не удалось: ${readParentError?.message ?? "запись не найдена"}`);
  const { data: cloudSteps, error: readStepsError } = await supabase
    .from("process_steps")
    .select("id,name,position,work_minutes,wait_minutes")
    .eq("process_id", process.id)
    .order("position", { ascending: true });
  if (readStepsError) throw new Error(`Запись могла сохраниться, но чтение этапов не удалось: ${readStepsError.message}`);
  const compare = (a: number, b: number) => Math.abs(a - b) < 0.000001;
  const match = cloudParent.name === process.name &&
    cloudParent.description === process.description &&
    cloudParent.is_demo === process.isDemo &&
    (cloudSteps ?? []).length === process.steps.length &&
    (cloudSteps ?? []).every((row, i) => {
      const step = process.steps[i];
      return Boolean(step) && row.id === step.id && row.name === step.name &&
        row.position === i && compare(Number(row.work_minutes), step.workMinutes) &&
        compare(Number(row.wait_minutes), step.waitMinutes);
    });
  if (!match) throw new Error("Данные записаны, но проверка совпадения не пройдена. Не повторяйте загрузку до проверки PostgreSQL.");
  return { status: "uploaded", stepCount: process.steps.length };
}
