import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const page = join(root, "src/app/cloud-processes/page.tsx");
if (!existsSync(page)) throw new Error("Missing src/app/cloud-processes/page.tsx. Run from the project root.");

const source = readFileSync(page, "utf8");
const checks = [
  ["v2.5.6 marker is installed", source.includes("FX_PROCESS_CREATION_UX_V256")],
  ["new process button label exists", source.includes('isNew ? "Создать процесс"')],
  ["existing process save label exists", source.includes('dirty ? "Сохранить изменения"')],
  ["unchanged process explains disabled state", source.includes(': "Нет изменений"')],
  ["busy state distinguishes create and save", source.includes('isNew ? "Создание..." : "Сохранение..."')],
  ["new process must contain at least one stage", source.includes("if (isNew && draft.steps.length === 0)")],
  ["new process button is disabled until a stage exists", source.includes("(isNew && draft.steps.length === 0)")],
  ["blank stage names disable save", source.includes("draft.steps.some((s) => !s.name.trim())")],
  ["new-process instructions are visible", source.includes("Заполните название процесса и добавьте хотя бы один этап.")],
  ["success message is user-facing", source.includes('Процесс создан и сохранён.')],
  ["refresh button is user-facing", source.includes(">Обновить список</button>")],
  ["process read function remains connected", source.includes("listCloudProcesses(supabase)")],
  ["actual save function remains connected", source.includes("saveCloudProcess(supabase, draft, wasNew)")],
  ["cloud delete function remains connected", source.includes("deleteCloudProcess(supabase, draft.id)")],
];

let passed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}: ${name}`);
  assert.ok(ok, name);
  passed++;
}
console.log(`All ${passed} v2.5.6 checks passed.`);
