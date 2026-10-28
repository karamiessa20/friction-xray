/** Idempotent, structure-checked Friction X-Ray v2.0 sidebar patch. */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
const files = [
  'src/app/decision-brief/page.tsx',
  'src/lib/decision-brief.ts',
  'src/lib/decision-brief-pdf.ts',
  'src/components/cloud-shell.tsx',
];
for (const file of files) if (!existsSync(resolve(file))) throw new Error(`Missing ${file}; check project folder and v2.0 ZIP extraction.`);
const shell = resolve('src/components/cloud-shell.tsx');
const original = readFileSync(shell, 'utf8');
const anchor = '["/plan-vs-actual", "План vs CSV", "plan-vs-actual"],';
const addition = '["/decision-brief", "Аналитическая записка", "decision-brief"],';
const typeAnchor = '| "bottleneck-lab" | "plan-vs-actual";';
const typeAddition = '| "bottleneck-lab" | "plan-vs-actual" | "decision-brief";';
if (original.includes(addition) && original.includes(typeAddition)) {
  console.log('OK: v2.0 navigation already installed; no changes.');
  process.exit(0);
}
if (original.includes('"decision-brief"') || original.split(anchor).length !== 2 || original.split(typeAnchor).length !== 2) {
  throw new Error('Unexpected or partially modified sidebar. No files changed. Send cloud-shell.tsx for inspection.');
}
const updated = original.replace(anchor, `${anchor}\n    ${addition}`).replace(typeAnchor, typeAddition);
const backup = resolve('docs/backup-v2.0/cloud-shell-before-v2.0.tsx');
mkdirSync(dirname(backup), { recursive: true });
if (!existsSync(backup)) writeFileSync(backup, original, 'utf8');
writeFileSync(shell, updated, 'utf8');
console.log('OK: Added /decision-brief sidebar item. Backup: docs/backup-v2.0/cloud-shell-before-v2.0.tsx');
