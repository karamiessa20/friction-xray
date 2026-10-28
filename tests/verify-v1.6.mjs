import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const pagePath = resolve('src/app/scenario-lab/page.tsx');
const pdfPath = resolve('src/lib/scenario-pdf.ts');
const dtsPath = resolve('src/types/pdfmake-browser.d.ts');
const installed = [pagePath, pdfPath, dtsPath].every(existsSync);
assert.ok(installed, 'PDF fix files are installed');
const page = readFileSync(pagePath, 'utf8');
const pdf = readFileSync(pdfPath, 'utf8');
function check(label, ok) { assert.ok(ok, label); console.log('PASS:', label); }

check('PDF file download button exists', page.includes('Скачать PDF (файл)'));
check('Browser print remains an optional fallback', page.includes('Печать через браузер'));
check('Scenario PDF export uses the existing calculated result', page.includes('baselineMinutes: result.baselineCycleMinutes') && page.includes('optimizedMinutes: result.optimizedCycleMinutes'));
check('User-facing PDF creation errors are handled', page.includes('Ошибка создания PDF:'));
check('Existing CSV export remains available', page.includes('Скачать сравнительный CSV'));
check('PDF module imports library only on user request', pdf.includes('import("pdfmake/build/pdfmake")'));
check('PDF uses embedded fonts with Cyrillic support', pdf.includes('pdfmake/build/vfs_fonts') && pdf.includes('font: "Roboto"'));
check('PDF export does not write to PostgreSQL', !pdf.includes('.from(') && !pdf.includes('.rpc('));
for (const file of [pagePath, pdfPath]) {
  const t = ts.transpileModule(readFileSync(file,'utf8'), { fileName:file, reportDiagnostics:true, compilerOptions:{ jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS }});
  assert.deepEqual(t.diagnostics ?? [], [], `TSX/TS syntax is valid: ${file}`);
}
check('PDF source and page TS syntax valid', true);

// Exercise pure document definition without fetching pdfmake itself.
const built = ts.transpileModule(pdf, { fileName:pdfPath, compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS} });
const exportsObj = {};
new Function('exports','require',built.outputText)(exportsObj, require);
const d = exportsObj.createScenarioPdfDefinition({
  processName:'Тест v0.8', source:'demo', targetStage:'Проверка заявки',
  waitReductionPercent:50, workReductionPercent:0, monthlyCases:100,
  baselineMinutes:43, optimizedMinutes:30, reductionPercent:30.232558,
  monthlyWaitingHoursAvoided:21.666667, estimatedNetMonthlyBenefitRub:0,
  stages:[{name:'Получение заявки',workMinutes:5,waitMinutes:2},{name:'Проверка заявки',workMinutes:10,waitMinutes:26}],
  comparisons:[0,25,50,75,100].map(p=>({waitReductionPercent:p,cycleMinutes:43-26*p/100,reductionPercent:26*p/43})),
});
check('Document definition has A4 format', d.pageSize === 'A4');
check('Document includes simulation source and limit notes', JSON.stringify(d).includes('Синтетический') && JSON.stringify(d).includes('прогноз'));
check('Document contains 5 comparison rows', d.content.some(c=>c.table?.body?.length===6));
check('Document contains expected 43 and 30 minute values', JSON.stringify(d).includes('43 мин') && JSON.stringify(d).includes('30 мин'));
console.log('All 13 v1.6 static/document-definition checks passed. Browser PDF download must still be tested locally.');
