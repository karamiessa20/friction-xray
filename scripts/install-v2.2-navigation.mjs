/** v2.2: safe, idempotent sidebar update. Does not modify database or other pages. */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
for (const path of ['src/components/cloud-shell.tsx','src/app/economic-intelligence/page.tsx','src/lib/economic-intelligence.ts','src/lib/economic-intelligence-pdf.ts']) {
  if (!existsSync(resolve(path))) throw new Error(`Missing ${path}. Open the project root and extract the v2.2 ZIP first.`);
}
const shell = resolve('src/components/cloud-shell.tsx');
const original = readFileSync(shell,'utf8');
const anchor='["/decision-brief", "Аналитическая записка", "decision-brief"],';
const addition='["/economic-intelligence", "Экономический эффект", "economic-intelligence"],';
const oldType='| "plan-vs-actual" | "decision-brief";';
const newType='| "plan-vs-actual" | "decision-brief" | "economic-intelligence";';
if (original.includes(addition) && original.includes(newType)) {
  console.log('OK: v2.2 sidebar already installed.'); process.exit(0);
}
if (original.includes('"economic-intelligence"') || original.split(anchor).length !== 2 || original.split(oldType).length !== 2) {
  throw new Error('Sidebar differs from the verified v2.0 structure. Nothing modified. Share src/components/cloud-shell.tsx for a safe fix.');
}
const updated=original.replace(anchor,`${anchor}\n    ${addition}`).replace(oldType,newType);
const backup=resolve('docs/backup-v2.2/cloud-shell-before-v2.2.tsx');
mkdirSync(dirname(backup),{recursive:true});
if (!existsSync(backup)) writeFileSync(backup,original,'utf8');
writeFileSync(shell,updated,'utf8');
console.log('OK: Added /economic-intelligence sidebar item. Backup saved in docs/backup-v2.2.');
