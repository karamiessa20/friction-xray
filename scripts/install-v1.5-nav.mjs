import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const path = join(root, 'src', 'components', 'cloud-shell.tsx');
if (!existsSync(path)) {
  console.error('ERROR: src/components/cloud-shell.tsx was not found. Open the main friction-xray folder.');
  process.exit(1);
}
const original = readFileSync(path, 'utf8');
let text = original;
const newLink = '["/scenario-lab", "Лаборатория сценариев", "scenario-lab"]';
const linkAnchor = '["/team-editor", "Редактор команды", "team-editor"],';
const typeAnchor = '| "team-editor";';

if (!text.includes(newLink)) {
  if (!text.includes(linkAnchor)) {
    console.error('ERROR: Navigation differs from the tested v1.3 structure. No changes made.');
    process.exit(1);
  }
  text = text.replace(linkAnchor, linkAnchor + '\n    ' + newLink + ',');
}
if (!text.includes('| "scenario-lab"')) {
  if (!text.includes(typeAnchor)) {
    console.error('ERROR: CloudShell active type differs from the tested structure. No changes made.');
    process.exit(1);
  }
  text = text.replace(typeAnchor, '| "team-editor" | "scenario-lab";');
}
if (!text.includes(newLink) || !text.includes('| "scenario-lab"')) {
  console.error('ERROR: Could not apply both navigation changes. No changes made.');
  process.exit(1);
}
text = text.replace('v1.3 · PostgreSQL', 'v1.5 · PostgreSQL');
if (text === original) {
  console.log('OK: Navigation for Scenario Lab is already configured. No changes needed.');
} else {
  const directory = join(root, 'docs', 'backup-v1.5');
  mkdirSync(directory, { recursive: true });
  const backup = join(directory, 'cloud-shell-before-v1.5.tsx');
  if (!existsSync(backup)) writeFileSync(backup, original, 'utf8');
  writeFileSync(path, text, 'utf8');
  console.log('OK: Added /scenario-lab to CloudShell navigation.');
  console.log('Backup: docs/backup-v1.5/cloud-shell-before-v1.5.tsx');
}
