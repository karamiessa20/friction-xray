/** Run: node tests/verify-v2.2.mjs — requires npm project's TypeScript dependency. */
import assert from 'node:assert/strict';
import { readFileSync, existsSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, copyFileSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const ts = require('typescript');
let checks = 0;
const check = (label, fn) => { fn(); checks++; console.log(`PASS ${checks}. ${label}`); };
const read = file => readFileSync(resolve(file),'utf8');
function load(file,mocks={}) {
  const js = ts.transpileModule(read(file), { compilerOptions: { module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020, jsx:ts.JsxEmit.ReactJSX } }).outputText;
  const mod={exports:{}};
  new Function('require','module','exports',js)((id) => {
    if (!Object.hasOwn(mocks,id)) throw new Error(`Unexpected dependency: ${id}`);
    return mocks[id];
  },mod,mod.exports);
  return mod.exports;
}
const bottle = load('src/lib/bottleneck-analysis.ts');
const variance = load('src/lib/plan-actual.ts');
const decision = load('src/lib/decision-brief.ts',{ '@/lib/bottleneck-analysis':bottle, '@/lib/plan-actual':variance });
const economics = load('src/lib/economic-intelligence.ts');
const pdf = load('src/lib/economic-intelligence-pdf.ts');
const brief=(baseline='observed',wait=50,id)=>decision.buildDecisionBrief(decision.DECISION_DEMO,{baseline,reductionPercent:wait,selectedStageId:id});
const calc=(a=economics.ECONOMIC_DEMO_ASSUMPTIONS,b=brief())=>economics.calculateEconomicImpact(b,a);
const x=calc();
check('demo calculation exists',()=>assert.ok(x));
check('observed source, CSV 49 minutes',()=>assert.equal(x.baselineCycleMinutes,49));
check('correct stage',()=>assert.equal(x.stageName,'Проверка заявки'));
check('selected wait saves 16 min',()=>assert.equal(x.waitMinutesSavedPerCase,16));
check('active work saves 2 min',()=>assert.equal(x.workMinutesSavedPerCase,2));
check('cycle after both reductions 31 min',()=>assert.equal(x.afterCycleMinutes,31));
check('total cycle reduction per case 18',()=>assert.equal(x.totalMinutesSavedPerCase,18));
check('monthly cycle-time summed 30h',()=>assert.equal(x.monthlyCycleHoursSaved,30));
check('monthly active-work capacity 3.333h',()=>assert.ok(Math.abs(x.monthlyWorkCapacityHours-10/3)<1e-9));
check('only 75% is monetizable',()=>assert.ok(Math.abs(x.monthlyMonetizableWorkHours-2.5)<1e-9));
check('estimated monthly benefit 1500 RUB',()=>assert.equal(x.estimatedGrossMonthlyRub,1500));
check('net monthly operating 1100 RUB',()=>assert.equal(x.netMonthlyOperatingRub,1100));
check('first-month cash effect -1900 RUB',()=>assert.equal(x.firstMonthNetRub,-1900));
check('annual gross estimated 18000',()=>assert.equal(x.annualGrossRub,18000));
check('annual total costs 7800',()=>assert.equal(x.annualTotalCostsRub,7800));
check('annual net 10200',()=>assert.equal(x.annualNetRub,10200));
check('annual ROI 130.769% given 7800 costs',()=>assert.ok(Math.abs(x.annualRoiPercent-10200/7800*100)<1e-6));
check('payback 3000 / 1100',()=>assert.ok(Math.abs(x.paybackMonths-3000/1100)<1e-9));
check('sensitivity realization options',()=>assert.deepEqual(x.sensitivity.map(z=>z.realizablePercent),[0,25,50,75,100]));
check('sensitivity 0% gross monetary benefit zero',()=>assert.equal(x.sensitivity[0].estimatedGrossMonthlyRub,0));
check('sensitivity 25% net 100',()=>assert.ok(Math.abs(x.sensitivity[1].netMonthlyOperatingRub-100)<1e-8));
check('sensitivity 100% net 1600',()=>assert.equal(x.sensitivity[4].netMonthlyOperatingRub,1600));
const waitOnly=calc({...economics.ECONOMIC_DEMO_ASSUMPTIONS,workReductionPercent:0,monthlyOperatingCostRub:0,oneTimeImplementationCostRub:0});
check('wait-only reduction still reduces cycle 49 to 33',()=>assert.equal(waitOnly.afterCycleMinutes,33));
check('wait-only reduction NEVER creates monetary savings',()=>assert.equal(waitOnly.estimatedGrossMonthlyRub,0));
check('wait-only reduction NEVER creates staff capacity',()=>assert.equal(waitOnly.monthlyWorkCapacityHours,0));
check('wait-only reduction no ROI when expenses zero',()=>assert.equal(waitOnly.annualRoiPercent,null));
check('wait-only reduction no payback without contribution',()=>assert.equal(waitOnly.paybackMonths,null));
const noRealize=calc({...economics.ECONOMIC_DEMO_ASSUMPTIONS,realizablePercent:0});
check('0 realizability zero monetized money',()=>assert.equal(noRealize.estimatedGrossMonthlyRub,0));
check('0 realizability negative net when costs remain',()=>assert.equal(noRealize.netMonthlyOperatingRub,-400));
check('0 realizability has no payback',()=>assert.equal(noRealize.paybackMonths,null));
const free=calc({...economics.ECONOMIC_DEMO_ASSUMPTIONS,monthlyOperatingCostRub:0,oneTimeImplementationCostRub:0});
check('free assumptions undefined ROI instead of Infinity',()=>assert.equal(free.annualRoiPercent,null));
check('zero implementation cost with positive contribution payback zero',()=>assert.equal(free.paybackMonths,0));
check('planned baseline 43, stage wait 26 -> 28 after wait+work',()=>assert.equal(calc(economics.ECONOMIC_DEMO_ASSUMPTIONS,brief('planned')).afterCycleMinutes,28));
check('different stage selected uses stage-specific work+wait',()=>assert.equal(calc(economics.ECONOMIC_DEMO_ASSUMPTIONS,brief('observed',50,'decision-demo-1')).afterCycleMinutes,47));
check('100% wait and 100% work cannot make negative cycle',()=>assert.ok(calc({...economics.ECONOMIC_DEMO_ASSUMPTIONS,workReductionPercent:100},brief('observed',100)).afterCycleMinutes>=0));
const invalid={ ...economics.ECONOMIC_DEMO_ASSUMPTIONS };
for (const [field,value] of [
  ['monthlyCases',0],['monthlyCases',1.5],['monthlyCases',Number.NaN],['monthlyCases',1000001],
  ['workReductionPercent',-1],['workReductionPercent',101],['workReductionPercent',Infinity],
  ['realizablePercent',101],['realizablePercent',-0.01],
  ['hourlyLaborCostRub',-1],['hourlyLaborCostRub',Infinity],
  ['monthlyOperatingCostRub',-1],['monthlyOperatingCostRub',Number.NaN],
  ['oneTimeImplementationCostRub',-1],['oneTimeImplementationCostRub',Infinity],
]) check(`rejects invalid assumption ${field}=${value}`,()=>assert.equal(calc({...invalid,[field]:value}),null));
check('does not accept missing brief',()=>assert.equal(economics.calculateEconomicImpact(null,invalid),null));
check('does not accept missing assumptions',()=>assert.equal(economics.calculateEconomicImpact(brief(),null),null));
const definition=pdf.createEconomicPdfDefinition(x);
const pdfText=JSON.stringify(definition);
check('Russian PDF A4',()=>assert.equal(definition.pageSize,'A4'));
check('PDF Cyrillic Roboto',()=>assert.equal(definition.defaultStyle.font,'Roboto'));
check('PDF has selected stage',()=>assert.ok(pdfText.includes('Проверка заявки')));
check('PDF includes 31 minute scenario',()=>assert.ok(pdfText.includes('49 / 31 мин')));
check('PDF has monthly gross estimated money',()=>assert.ok(pdfText.includes('1 500 ₽') || pdfText.includes('1 500 ₽') || pdfText.includes('1500 ₽')));
check('PDF includes no-payscale disclaimer',()=>assert.ok(pdfText.includes('не считается прямой денежной экономией')));
check('PDF includes 12-month horizon',()=>assert.ok(pdfText.includes('12 месяцев')));
check('PDF includes sources',()=>assert.ok(pdfText.includes('СИНТЕТИЧЕСКОЕ ДЕМО')));
check('PDF has sensitivity',()=>assert.ok(pdfText.includes('Чувствительность')));
check('PDF says not verified profit',()=>assert.ok(pdfText.includes('не подтверждённая прибыль')));
const page=read('src/app/economic-intelligence/page.tsx');
check('page is client-side',()=>assert.ok(page.startsWith('"use client";')));
check('page validates Supabase user',()=>assert.ok(page.includes('supabase.auth.getUser()')));
check('page rechecks accessible processes during load',()=>assert.equal((page.match(/listCloudProcesses\(supabase\)/g)||[]).length,2));
check('page only loads dataset after authorized process selection',()=>assert.ok(page.indexOf('const process = authorized.find') < page.indexOf('loadCloudDataset(supabase, process.id)')));
check('page rejects dataset mismatch',()=>assert.ok(page.includes('!datasetCompatible(process, dataset)')));
check('page computes event summary',()=>assert.ok(page.includes('summarizeEvents(process.steps, dataset.entries)')));
check('page prohibits database write operations',()=>assert.ok(!/\.(insert|update|delete|upsert)\s*\(/.test(page)));
check('page exposes financial and nonfinancial KPIs',()=>assert.ok(page.includes('Высвобождаемая рабочая ёмкость') && page.includes('Чистый месячный операционный эффект')));
check('page has CSV injection defense',()=>assert.ok(page.includes('safe.replace(/"/g')));
check('page writes CSV with UTF8 BOM',()=>assert.ok(page.includes('"\\uFEFF"')));
check('page has PDF download',()=>assert.ok(page.includes('Скачать экономическое обоснование PDF')));
check('page does not overwrite existing route or shell',()=>assert.ok(!page.includes('window.location.href')));
check('page disabled CSV baseline without dataset',()=>assert.ok(page.includes('disabled={!observedAvailable}')));
for (const path of ['src/lib/economic-intelligence.ts','src/lib/economic-intelligence-pdf.ts','src/app/economic-intelligence/page.tsx']) {
  check(`TypeScript transpile of ${path}`,()=>{
    const transpiled=ts.transpileModule(read(path),{fileName:path,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}});
    assert.equal((transpiled.diagnostics??[]).filter(x=>x.category===ts.DiagnosticCategory.Error).length,0);
  });
}
const script=resolve('scripts/install-v2.2-navigation.mjs');
const tmp=mkdtempSync(join(tmpdir(),'fx22-'));
try {
  for (const path of ['src/app/economic-intelligence/page.tsx','src/lib/economic-intelligence.ts','src/lib/economic-intelligence-pdf.ts']) {
    const dest=join(tmp,path); mkdirSync(dirname(dest),{recursive:true}); copyFileSync(resolve(path),dest);
  }
  const shell=join(tmp,'src/components/cloud-shell.tsx'); mkdirSync(dirname(shell),{recursive:true});
  const before='export function CloudShell() {\n type Active = "dashboard" | "plan-vs-actual" | "decision-brief";\nconst nav = [["/decision-brief", "Аналитическая записка", "decision-brief"],]; return nav; }';
  writeFileSync(shell,before);
  const first=execFileSync(process.execPath,[script],{cwd:tmp,encoding:'utf8'});
  check('installer succeeds with v2.0 shell',()=>assert.ok(first.includes('Added /economic-intelligence')));
  const after=readFileSync(shell,'utf8');
  check('installer adds one navigation link',()=>assert.equal(after.split('"/economic-intelligence"').length-1,1));
  check('installer extends active union',()=>assert.ok(after.includes('| "decision-brief" | "economic-intelligence";')));
  check('installer retains byte-exact backup',()=>assert.equal(readFileSync(join(tmp,'docs/backup-v2.2/cloud-shell-before-v2.2.tsx'),'utf8'),before));
  check('installer idempotent on second call',()=>assert.ok(execFileSync(process.execPath,[script],{cwd:tmp,encoding:'utf8'}).includes('already installed')));
  check('installer avoids repeated navigation',()=>assert.equal(readFileSync(shell,'utf8').split('"/economic-intelligence"').length-1,1));
  writeFileSync(shell,'different file');
  let rejected=false; try {execFileSync(process.execPath,[script],{cwd:tmp,stdio:'ignore'});}catch{rejected=true;}
  check('installer rejects unexpected sidebar',()=>assert.equal(rejected,true));
  check('installer preserves unsupported sidebar',()=>assert.equal(readFileSync(shell,'utf8'),'different file'));
} finally { rmSync(tmp,{recursive:true,force:true}); }
check('Arabic usage guide included',()=>assert.ok(existsSync(resolve('docs/24-v2.2-install-ar.md'))));
check('Russian demonstration notes included',()=>assert.ok(existsSync(resolve('docs/25-v2.2-demo-ru.md'))));
console.log(`All ${checks} v2.2 checks passed.`);
