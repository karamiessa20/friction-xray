/** Safe, idempotent navigation patch for Friction X-Ray v1.8.1 -> v1.9. */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
const page = resolve('src/app/plan-vs-actual/page.tsx');
const library = resolve('src/lib/plan-actual.ts');
const shell = resolve('src/components/cloud-shell.tsx');
for (const file of [page, library, shell]) {
  if (!existsSync(file)) throw new Error(`Missing ${file}. Open the correct project folder and unpack v1.9.`);
}
const original = readFileSync(shell, 'utf8');
const newEntry = '["/plan-vs-actual", "План vs CSV", "plan-vs-actual"]';
const anchor = '["/bottleneck-lab", "Диагностика узких мест", "bottleneck-lab"],';
const typeAnchor = '| "bottleneck-lab";';
const newType = '| "bottleneck-lab" | "plan-vs-actual";';
if (original.includes(newEntry) && original.includes(newType)) {
  console.log('OK: v1.9 navigation was already installed. Nothing changed.');
  process.exit(0);
}
if (original.includes(newEntry) || original.includes('"plan-vs-actual"')) {
  throw new Error('Partial v1.9 navigation detected: nothing modified. Send git diff for inspection.');
}
if (original.split(anchor).length !== 2 || original.split(typeAnchor).length !== 2) {
  throw new Error('Unexpected navigation structure: nothing modified. Please share src/components/cloud-shell.tsx before manual editing.');
}
const patched = original.replace(anchor, `${anchor}\n    ${newEntry},`).replace(typeAnchor, newType);
const backup = resolve('docs/backup-v1.9/cloud-shell-before-v1.9.tsx');
mkdirSync(dirname(backup), { recursive: true });
if (!existsSync(backup)) writeFileSync(backup, original, 'utf8');
writeFileSync(shell, patched, 'utf8');
console.log('OK: Added /plan-vs-actual to the sidebar. Backup: docs/backup-v1.9/cloud-shell-before-v1.9.tsx');
