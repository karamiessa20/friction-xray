/** UI preference only: never used for database authorization. Supabase RLS remains authoritative. */
const KEY = "friction-xray-selected-cloud-process-v1";

export function getPreferredCloudProcessId(): string {
  try { return window.localStorage.getItem(KEY) ?? ""; } catch { return ""; }
}
export function setPreferredCloudProcessId(id: string): void {
  try { window.localStorage.setItem(KEY, id); } catch { /* Storage may be unavailable. */ }
}
