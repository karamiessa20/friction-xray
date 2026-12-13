import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

const root = process.cwd();
const target = join(root, "src/app/cloud-processes/page.tsx");
const backupDir = join(root, "docs/backup-v2.5.6");
const backup = join(backupDir, "cloud-processes-before-v2.5.6.tsx");
const expectedGitBlobSha = "fc493465ac2a767f7110c7c4f65eb632b947bdca";
const marker = "FX_PROCESS_CREATION_UX_V256";

const normalize = (value) => value.replace(/\r\n/g, "\n");

function gitBlobSha(value) {
  const normalized = normalize(value);
  const bytes = Buffer.from(normalized, "utf8");
  return createHash("sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");
}

if (!existsSync(target)) {
  console.error("STOP: src/app/cloud-processes/page.tsx was not found. Run this installer from the Friction X-Ray project root.");
  process.exit(1);
}

const original = readFileSync(target, "utf8");

if (original.includes(marker)) {
  console.log("OK: v2.5.6 is already installed. No files changed.");
  process.exit(0);
}

const actualGitBlobSha = gitBlobSha(original);
if (actualGitBlobSha !== expectedGitBlobSha) {
  console.error("STOP: The cloud-processes page differs from the expected v2.5.5 source.");
  console.error(`Expected Git blob: ${expectedGitBlobSha}`);
  console.error(`Found Git blob:    ${actualGitBlobSha}`);
  console.error("No files were modified. Preserve your local changes and send this message for review.");
  process.exit(1);
}

const replacements = [
  [
    'const fmt = (n: number) => Number(n.toFixed(2)).toLocaleString("ru-RU");',
    '// FX_PROCESS_CREATION_UX_V256 — clear create/save states; database implementation unchanged.\nconst fmt = (n: number) => Number(n.toFixed(2)).toLocaleString("ru-RU");',
    "add v2.5.6 marker",
  ],
  [
    'setNotice(`Получено из PostgreSQL: ${next.length} процессов.`);',
    'setNotice(`Загружено процессов: ${next.length}.`);',
    "hide database brand in process count",
  ],
  [
    'setNotice("Новый процесс ещё не сохранён в PostgreSQL.");',
    'setNotice("Заполните название процесса и добавьте хотя бы один этап. Затем нажмите «Создать процесс».");',
    "explain new-process steps",
  ],
  [
    '    if (!draft.name.trim()) { setError(true); setNotice("Укажите название процесса."); return; }\n    if (draft.steps.some((s) => !s.name.trim())) { setError(true); setNotice("Все этапы должны иметь названия."); return; }',
    '    if (!draft.name.trim()) { setError(true); setNotice("Укажите название процесса."); return; }\n    if (isNew && draft.steps.length === 0) { setError(true); setNotice("Добавьте хотя бы один этап, чтобы создать процесс."); return; }\n    if (draft.steps.some((s) => !s.name.trim())) { setError(true); setNotice("Все этапы должны иметь названия."); return; }',
    "require at least one stage for a new process",
  ],
  [
    'setNotice("Сохранение в PostgreSQL...");',
    'setNotice(isNew ? "Создание процесса..." : "Сохранение изменений...");',
    "show user-facing progress",
  ],
  [
    'setNotice(wasNew ? "Процесс создан и проверен в PostgreSQL." : "Изменения сохранены и проверены в PostgreSQL.");',
    'setNotice(wasNew ? "Процесс создан и сохранён." : "Изменения сохранены.");',
    "show user-facing success",
  ],
  [
    'if (!window.confirm(`БЕЗВОЗВРАТНО удалить процесс «${draft.name}» и все его этапы из Supabase? Локальные процессы на /processes не изменятся.`)) return;',
    'if (!window.confirm(`Удалить процесс «${draft.name}» и все его этапы из облака? Локальные процессы на /processes не изменятся.`)) return;',
    "hide database brand in delete confirmation",
  ],
  [
    'setNotice("Процесс удалён из Supabase. Браузерные копии не изменены.");',
    'setNotice("Процесс удалён из облака. Браузерные копии не изменены.");',
    "show user-facing delete success",
  ],
  [
    '<p className="mt-2 text-sm text-slate-400">v0.8 · PostgreSQL + Supabase Auth · Ручное сохранение</p>',
    '<p className="mt-2 text-sm text-slate-400">v0.8 · Облачное хранение · Ручное сохранение</p>',
    "remove backend implementation details from subtitle",
  ],
  [
    'Никакие изменения не отправляются в PostgreSQL до нажатия «Сохранить».',
    'Никакие изменения не отправляются в облако до нажатия кнопки сохранения.',
    "use user-facing cloud wording",
  ],
  [
    '>Обновить из PostgreSQL</button>',
    '>Обновить список</button>',
    "rename refresh button",
  ],
  [
    'Пока нет этапов. Добавьте хотя бы один для демонстрации.',
    'Добавьте хотя бы один этап, чтобы сохранить процесс и перейти к анализу.',
    "clarify empty-stage state",
  ],
  [
    '<button type="button" disabled={busy || !signedIn || !dirty || !draft.name.trim()} onClick={() => void save()} className="rounded-lg bg-cyan-400 px-6 py-3 font-bold text-slate-950 disabled:opacity-40">{busy ? "Сохранение..." : "Сохранить в PostgreSQL"}</button>',
    '<button type="button" disabled={busy || !signedIn || !dirty || !draft.name.trim() || (isNew && draft.steps.length === 0) || draft.steps.some((s) => !s.name.trim())} onClick={() => void save()} className="rounded-lg bg-cyan-400 px-6 py-3 font-bold text-slate-950 disabled:opacity-40">{busy ? (isNew ? "Создание..." : "Сохранение...") : isNew ? "Создать процесс" : dirty ? "Сохранить изменения" : "Нет изменений"}</button>',
    "use clear create/save/no-changes button labels",
  ],
];

let updated = normalize(original);
for (const [before, after, label] of replacements) {
  const occurrences = updated.split(before).length - 1;
  if (occurrences !== 1) {
    console.error(`STOP: Expected exactly one match for "${label}", found ${occurrences}.`);
    console.error("No project files were modified.");
    process.exit(1);
  }
  updated = updated.replace(before, after);
}

const required = [
  marker,
  "Создать процесс",
  "Сохранить изменения",
  "Нет изменений",
  "Обновить список",
  "Добавьте хотя бы один этап, чтобы создать процесс.",
  "Процесс создан и сохранён.",
];
for (const item of required) {
  if (!updated.includes(item)) {
    console.error(`STOP: Post-patch verification failed: ${item}`);
    console.error("No project files were modified.");
    process.exit(1);
  }
}

if (existsSync(backup) && normalize(readFileSync(backup, "utf8")) !== normalize(original)) {
  console.error("STOP: An existing v2.5.6 backup contains different content. No project files were modified.");
  process.exit(1);
}

mkdirSync(backupDir, { recursive: true });
if (!existsSync(backup)) {
  writeFileSync(backup, original, { flag: "wx" });
}

const preserveCRLF = original.includes("\r\n");
const output = preserveCRLF ? updated.replace(/\n/g, "\r\n") : updated;
writeFileSync(target, output, "utf8");

console.log("OK: Friction X-Ray v2.5.6 process-creation UX installed.");
console.log("OK: New processes require a name and at least one stage.");
console.log("OK: Buttons now distinguish create, save changes, and no changes.");
console.log("OK: PostgreSQL/Supabase implementation and database calls were not changed.");
console.log("OK: Original page backed up to docs/backup-v2.5.6/cloud-processes-before-v2.5.6.tsx");
