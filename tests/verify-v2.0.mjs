import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, existsSync, mkdtempSync, rmSync, copyFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const ts = require('typescript');
let n = 0;
function check(name, fn) { fn(); console.log(`PASS ${++n}. ${name}`); }
const read = path => readFileSync(resolve(path), 'utf8');
function load(path, mocks = {}) {
  const js = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (!Object.prototype.hasOwnProperty.call(mocks, id)) throw new Error(`Unexpected import ${id}`);
    return mocks[id];
  }, module, module.exports);
  return module.exports;
}
const bottleneck = load('src/lib/bottleneck-analysis.ts');
const variance = load('src/lib/plan-actual.ts');
const { buildDecisionBrief, DECISION_DEMO } = load('src/lib/decision-brief.ts', {
  '@/lib/bottleneck-analysis': bottleneck, '@/lib/plan-actual': variance,
});
const { createDecisionBriefPdfDefinition } = load('src/lib/decision-brief-pdf.ts');
const simple = (baseline = 'observed', reductionPercent = 50, selectedStageId) =>
  buildDecisionBrief(DECISION_DEMO, { baseline, reductionPercent, selectedStageId });
const d = simple();
check('bundled demo is valid', () => assert.ok(d));
check('plan totals 43', () => assert.equal(d.planned.baselineCycleMinutes, 43));
check('CSV totals 49', () => assert.equal(d.observed.baselineCycleMinutes, 49));
check('CSV vs plan delta +6', () => assert.equal(d.comparison.totalDelta, 6));
check('case count preserved', () => assert.equal(d.comparison.caseCount, 3));
check('no work time variation', () => assert.equal(d.comparison.workDelta, 0));
check('waiting delta +6', () => assert.equal(d.comparison.waitDelta, 6));
check('default scenario baseline observed', () => assert.equal(d.baseline, 'observed'));
check('CSV waiting total 34', () => assert.equal(d.analysis.totalWaitMinutes, 34));
check('top stage is validation', () => assert.equal(d.selected.name, 'Проверка заявки'));
check('observed top wait 32', () => assert.equal(d.selected.waitMinutes, 32));
check('scenario saves 16', () => assert.equal(d.scenario.savedMinutes, 16));
check('scenario 49 -> 33', () => assert.equal(d.scenario.afterMinutes, 33));
check('scenario percent about 32.65', () => assert.ok(Math.abs(d.scenario.improvementPercent - 16 / 49 * 100) < 0.00001));
check('five alternatives', () => assert.equal(d.alternatives.length, 5));
check('alternative percentages', () => assert.deepEqual(d.alternatives.map(x => x.reductionPercent), [0,25,50,75,100]));
check('alternative cycle lengths', () => assert.deepEqual(d.alternatives.map(x => x.afterMinutes), [49,41,33,25,17]));
check('0% reduction no savings', () => assert.equal(simple('observed',0).scenario.afterMinutes,49));
check('100% reduction 49 -> 17', () => assert.equal(simple('observed',100).scenario.afterMinutes,17));
check('planned scenario 43 -> 30', () => assert.equal(simple('planned').scenario.afterMinutes,30));
check('planned top waiting 26', () => assert.equal(simple('planned').selected.waitMinutes,26));
check('alternate stage observed scenario 49 -> 48', () => assert.equal(simple('observed',50,'decision-demo-1').scenario.afterMinutes,48));
check('alternate stage planned scenario 43 -> 42', () => assert.equal(simple('planned',50,'decision-demo-1').scenario.afterMinutes,42));
check('selected stage matches requested ID', () => assert.equal(simple('observed',50,'decision-demo-1').selected.id,'decision-demo-1'));
check('unrecognized stage ID rejected', () => assert.equal(simple('observed',50,'missing'),null));
check('negative reduction rejected', () => assert.equal(simple('observed',-1),null));
check('too high reduction rejected', () => assert.equal(simple('observed',101),null));
check('NaN reduction rejected', () => assert.equal(simple('observed',NaN),null));
check('no steps rejected', () => assert.equal(buildDecisionBrief({ ...DECISION_DEMO, planned: [] },{baseline:'observed', reductionPercent:50}),null));
check('negative wait rejected', () => assert.equal(buildDecisionBrief({ ...DECISION_DEMO, planned: [{ ...DECISION_DEMO.planned[0], waitMinutes: -1 }, DECISION_DEMO.planned[1]] },{baseline:'observed', reductionPercent:50}),null));
check('mismatching CSV stage IDs rejected', () => assert.equal(buildDecisionBrief({ ...DECISION_DEMO, observed: [{ ...DECISION_DEMO.observed[0], id:'foreign' },DECISION_DEMO.observed[1]] },{baseline:'observed', reductionPercent:50}),null));
check('caseCount zero rejected', () => assert.equal(buildDecisionBrief({ ...DECISION_DEMO, caseCount:0 },{baseline:'observed', reductionPercent:50}),null));
check('missing caseCount with CSV rejected', () => assert.equal(buildDecisionBrief({ ...DECISION_DEMO, caseCount:undefined },{baseline:'observed', reductionPercent:50}),null));
const noCsv = { processName:'Без журнала CSV', origin:'cloud', planned: DECISION_DEMO.planned };
const planOnly = buildDecisionBrief(noCsv, {baseline:'planned',reductionPercent:50});
check('no-CSV plan still works', () => assert.ok(planOnly));
check('no-CSV has no comparison', () => assert.equal(planOnly.comparison,null));
check('no-CSV has no observed diagnosis', () => assert.equal(planOnly.observed,null));
check('no-CSV cannot masquerade as observed', () => assert.equal(buildDecisionBrief(noCsv,{baseline:'observed',reductionPercent:50}),null));
check('invalid origin rejected', () => assert.equal(buildDecisionBrief({ ...noCsv, origin:'unknown' },{baseline:'planned',reductionPercent:50}),null));
check('empty process name rejected', () => assert.equal(buildDecisionBrief({ ...noCsv, processName:' ' },{baseline:'planned',reductionPercent:50}),null));
check('observed rows matched by IDs', () => assert.equal(buildDecisionBrief({ ...DECISION_DEMO, observed:[...DECISION_DEMO.observed].reverse() },{baseline:'observed',reductionPercent:50}).comparison.totalDelta,6));
const pdf = createDecisionBriefPdfDefinition(d);
const allPdf = JSON.stringify(pdf);
check('PDF A4 layout', () => assert.equal(pdf.pageSize,'A4'));
check('PDF Cyrillic Roboto font', () => assert.equal(pdf.defaultStyle.font,'Roboto'));
check('PDF contains process name', () => assert.ok(allPdf.includes('Обработка студенческой заявки')));
check('PDF includes synthetic disclaimer', () => assert.ok(allPdf.includes('СИНТЕТИЧЕСКОЕ')));
check('PDF includes CSV sample count', () => assert.ok(allPdf.includes('заявок: 3')));
check('PDF includes selected stage', () => assert.ok(allPdf.includes('Проверка заявки')));
check('PDF includes 5-scenario table heading', () => assert.ok(allPdf.includes('Чувствительность')));
check('PDF includes methodology and limitations', () => assert.ok(allPdf.includes('не подтверждённый результат внедрения')));
check('PDF includes 33-minute scenario', () => assert.ok(allPdf.includes('33 мин')));
check('PDF handles no-CSV without bogus CSV data', () => assert.ok(JSON.stringify(createDecisionBriefPdfDefinition(planOnly)).includes('CSV: недоступен')));
const source = read('src/app/decision-brief/page.tsx');
check('page checks Supabase user', () => assert.ok(source.includes('supabase.auth.getUser()')));
check('page lists authorized processes', () => assert.ok(source.includes('listCloudProcesses(supabase)')));
check('page rechecks process when analyzing', () => assert.ok((source.match(/listCloudProcesses\(supabase\)/g) || []).length === 2));
check('page loads dataset only after access check', () => assert.ok(source.indexOf('const process = processes.find') < source.indexOf('loadCloudDataset(supabase, process.id)')));
check('page rejects stale dataset', () => assert.ok(source.includes('if (!datasetCompatible(process, dataset))')));
check('page uses validated event averages', () => assert.ok(source.includes('summarizeEvents(process.steps, dataset.entries)')));
check('page sets planned baseline when no CSV', () => assert.ok(source.includes('dataset ? "observed" : "planned"')));
check('page does not write to Supabase', () => assert.ok(!/\.(insert|update|delete|upsert)\s*\(/.test(source)));
check('page has PDF button', () => assert.ok(source.includes('Скачать единый PDF')));
check('page has CSV export protection', () => assert.ok(source.includes('safe.replace(/"/g')));
check('page CSV export uses BOM', () => assert.ok(source.includes('\\uFEFF')));
check('page includes data-source distinction', () => assert.ok(source.includes('Плановые оценки') && source.includes('Среднее CSV')));
check('page has no monetary promise', () => assert.ok(source.includes('Денежная экономия здесь не рассчитывается')));
check('page is client component', () => assert.ok(source.startsWith('"use client";')));
for (const path of ['src/app/decision-brief/page.tsx','src/lib/decision-brief.ts','src/lib/decision-brief-pdf.ts']) {
  const transformed = ts.transpileModule(read(path), { fileName:path, reportDiagnostics:true, compilerOptions: {jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020} });
  check(`transpiles ${path}`, () => assert.equal((transformed.diagnostics ?? []).filter(x=>x.category===ts.DiagnosticCategory.Error).length,0));
}
const script = resolve('scripts/install-v2.0-navigation.mjs');
const tmp = mkdtempSync(join(tmpdir(),'fx20-'));
try {
  for (const file of ['src/app/decision-brief/page.tsx','src/lib/decision-brief.ts','src/lib/decision-brief-pdf.ts']) {
    const dest = join(tmp,file); mkdirSync(resolve(dest,'..'),{recursive:true});copyFileSync(resolve(file),dest);
  }
  mkdirSync(join(tmp,'src/components'),{recursive:true});
  const before = `export function CloudShell({active}) {\nconst a: "dashboard" | "bottleneck-lab" | "plan-vs-actual";\nconst nav = [["/plan-vs-actual", "План vs CSV", "plan-vs-actual"],]; return nav; }`;
  const shell = join(tmp,'src/components/cloud-shell.tsx');writeFileSync(shell,before);
  const output = execFileSync(process.execPath,[script],{cwd:tmp,encoding:'utf8'});
  check('installer succeeds with expected v1.9 anchors', () => assert.ok(output.includes('Added /decision-brief')));
  const after = readFileSync(shell,'utf8');
  check('installer adds exactly one route', () => assert.equal(after.split('["/decision-brief"').length-1,1));
  check('installer extends active type', () => assert.ok(after.includes('| "plan-vs-actual" | "decision-brief";')));
  check('installer creates intact backup', () => assert.equal(readFileSync(join(tmp,'docs/backup-v2.0/cloud-shell-before-v2.0.tsx'),'utf8'),before));
  const rerun = execFileSync(process.execPath,[script],{cwd:tmp,encoding:'utf8'});
  check('installer is idempotent', () => assert.ok(rerun.includes('already installed')));
  check('installer leaves exactly one route on rerun', () => assert.equal(readFileSync(shell,'utf8').split('["/decision-brief"').length-1,1));
  writeFileSync(shell,'unexpected sidebar');
  let failed = false;
  try { execFileSync(process.execPath,[script],{cwd:tmp,stdio:'ignore'}); } catch { failed=true; }
  check('installer rejects unsupported sidebar rather than overwriting', () => assert.ok(failed));
  check('installer preserves unsupported sidebar file', () => assert.equal(readFileSync(shell,'utf8'),'unexpected sidebar'));
} finally { rmSync(tmp,{recursive:true,force:true}); }
check('Arabic installation guide exists', () => assert.ok(existsSync(resolve('docs/22-v2.0-install-ar.md'))));
check('Russian demo guide exists', () => assert.ok(existsSync(resolve('docs/23-v2.0-demo-ru.md'))));
console.log(`All ${n} v2.0 checks passed.`);
