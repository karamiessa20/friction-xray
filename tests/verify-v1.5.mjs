import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import ts from 'typescript';
import { resolve } from 'node:path';

const pagePath = 'src/app/scenario-lab/page.tsx';
const shellPath = 'src/components/cloud-shell.tsx';
const economicsPath = resolve('src/lib/economic-analysis.ts');
assert.ok(existsSync(pagePath), 'Scenario Lab page is installed');
assert.ok(existsSync(shellPath), 'CloudShell exists');
assert.ok(existsSync(economicsPath), 'Existing economics calculation module exists');
const page = readFileSync(pagePath, 'utf8');
const shell = readFileSync(shellPath, 'utf8');
function check(label, ok) { assert.ok(ok, label); console.log(`PASS: ${label}`); }
check('Navigation link /scenario-lab exists', shell.includes('["/scenario-lab", "Лаборатория сценариев", "scenario-lab"]'));
check('CloudShell type includes new page', shell.includes('| "scenario-lab"'));
check('Scenario Lab is explicitly a client component', page.trimStart().startsWith('"use client";'));
check('Existing economic algorithm reused', page.includes('calculateEconomicScenario'));
check('PostgreSQL operations loaded read-only', page.includes('listCloudProcesses(client)') && !page.includes('client.from(') && !page.includes('.rpc('));
check('Demo labels synthetic source', page.includes('СИНТЕТИЧЕСКИЕ ДАННЫЕ') && page.includes('синтетические данные'));
check('CSV report supported and formula protected', page.includes('downloadCsv(lines)') && page.includes('Prevent spreadsheet formula injection'));
check('No new high-privilege secret exposed', !/service_role|sb_secret_|SUPABASE_SERVICE_ROLE/.test(page));

// The same production economic algorithm must reproduce the known demo.
const syntax = ts.transpileModule(page, {
  fileName: pagePath, reportDiagnostics: true,
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
assert.deepEqual(syntax.diagnostics ?? [], [], 'Scenario Lab TSX must parse correctly');
const transpiled = ts.transpileModule(readFileSync(economicsPath, 'utf8'), {
  fileName: economicsPath, reportDiagnostics: true,
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
assert.deepEqual(transpiled.diagnostics ?? [], [], 'Existing economic TS module must parse correctly');
const { calculateEconomicScenario, DEFAULT_ECONOMICS } = await import('data:text/javascript;base64,' + Buffer.from(transpiled.outputText).toString('base64'));
const stages = [
  { id: 'a', name: 'Получение заявки', workMinutes: 5, waitMinutes: 2 },
  { id: 'b', name: 'Проверка заявки', workMinutes: 10, waitMinutes: 26 },
];
const settings = { ...DEFAULT_ECONOMICS, stageId: 'b', monthlyCases: 100, hourlyRateRub: 500, waitReductionPercent: 50, workReductionPercent: 0, realizablePercent: 0 };
const r = calculateEconomicScenario(stages, settings);
check('Baseline cycle equals 43 minutes', r?.baselineCycleMinutes === 43);
check('50% target waiting reduction yields 30 minutes', r?.optimizedCycleMinutes === 30);
check('Expected reduction is approximately 30.23%', Math.abs((r?.reductionPercent ?? 0) - 30.232558139534884) < 0.00001);
check('Monthly waiting hours avoided equals 21.67', Math.abs((r?.monthlyWaitingHoursAvoided ?? 0) - 21.6666666667) < 0.00001);
check('Waiting-only reduction does not imply cash saving', r?.estimatedMonthlyCashSavingRub === 0);
check('Negative labor input is rejected', calculateEconomicScenario([{ ...stages[0], workMinutes: -1 }, stages[1]], settings) === null);
console.log('All 14 v1.5 checks passed. Live Netlify auth and Supabase still require manual testing.');
