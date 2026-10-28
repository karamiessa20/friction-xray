/**
 * Friction X-Ray v1.8.1: force a fresh same-tab navigation for diagnostic handoffs.
 * Next.js client-side route preservation can leave the Scenario Lab effect mounted
 * between back/forward transitions. sessionStorage survives a document reload.
 * No changes to calculations, PDF, authentication, or Supabase.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';

const filename = resolve('src/app/bottleneck-lab/page.tsx');
const receiver = resolve('src/app/scenario-lab/page.tsx');
const helper = resolve('src/lib/diagnostic-handoff.ts');

for (const file of [filename, receiver, helper]) {
  if (!existsSync(file)) throw new Error(`Missing required v1.8 file: ${file}. Nothing modified.`);
}
const original = readFileSync(filename, 'utf8');
const target = 'window.location.assign("/scenario-lab?fx_handoff=1");';
const oldCall = 'router.push("/scenario-lab");';
const routerImport = 'import { useRouter } from "next/navigation";\n';
const routerInit = '  const router = useRouter();\n';

if (original.includes(target)) {
  console.log('OK: v1.8.1 handoff navigation is already fixed. No changes made.');
  process.exit(0);
}
if (!original.includes('saveScenarioHandoff') || !original.includes('openInScenarioLab') ||
    !readFileSync(receiver, 'utf8').includes('takeScenarioHandoff')) {
  throw new Error('v1.8 integration not found. Nothing modified. Install and test v1.8 first.');
}
for (const marker of [oldCall, routerImport, routerInit]) {
  if (original.split(marker).length !== 2) {
    throw new Error(`Unexpected source structure or duplicate marker: ${marker.trim()}. Nothing modified.`);
  }
}
let updated = original
  .replace(routerImport, '')
  .replace(routerInit, '')
  .replace(oldCall, `// Full, same-tab navigation guarantees a fresh receiver mount after a prior scenario visit.\n      // The handoff token is only a flag; no process data or credentials appear in the URL.\n      ${target}`);
if (updated === original) throw new Error('Patch had no effect. Nothing modified.');

const backupDir = resolve('docs/backup-v1.8.1');
mkdirSync(backupDir, { recursive: true });
const backup = resolve('docs/backup-v1.8.1/bottleneck-before-route-fix.tsx');
if (!existsSync(backup)) writeFileSync(backup, original, 'utf8');
const tmp = filename + '.v181-tmp';
writeFileSync(tmp, updated, 'utf8');
renameSync(tmp, filename);
console.log('OK: v1.8.1 navigation hotfix installed.');
console.log('The chosen stage now opens Scenario Lab with a fresh same-tab page load.');
console.log('Original copied to docs/backup-v1.8.1/bottleneck-before-route-fix.tsx');
