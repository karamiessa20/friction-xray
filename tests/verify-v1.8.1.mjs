import { strict as assert } from 'node:assert';
import { existsSync, readFileSync, mkdtempSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');
let checks=0;
function check(name, fn){fn();console.log(`PASS ${++checks}: ${name}`)}
const diag='src/app/bottleneck-lab/page.tsx';
const scen='src/app/scenario-lab/page.tsx';
const helper='src/lib/diagnostic-handoff.ts';
const installer='scripts/install-v1.8.1-route-fix.mjs';
for (const f of [diag,scen,helper,installer]) check(`exists: ${f}`,()=>assert.ok(existsSync(f)));
const a=readFileSync(diag,'utf8');
const b=readFileSync(scen,'utf8');
const c=readFileSync(helper,'utf8');
check('navigation forces full same-origin load',()=>assert.ok(a.includes('window.location.assign("/scenario-lab?fx_handoff=1")')));
check('old client navigation removed from diagnostics',()=>assert.ok(!a.includes('router.push("/scenario-lab")')));
check('top bottleneck still calls transfer',()=>assert.ok(a.includes('openInScenarioLab(diagnosis.topBottleneck!')));
check('individual stage still calls transfer',()=>assert.ok(a.includes('openInScenarioLab(s)')));
check('demo sends chosen stage ID',()=>assert.ok(a.includes('stageId: stage.id')));
check('cloud sends process ID only',()=>assert.ok(a.includes('processId: analyzedCloudId')));
check('receiver still accepts transfer',()=>assert.ok(b.includes('takeScenarioHandoff()')));
check('receiver still applies chosen stage',()=>assert.ok(b.includes('setStageId(transfer.stageId)')));
check('receiver still applies percent',()=>assert.ok(b.includes('setWaitReduction(transfer.reductionPercent)')));
check('cloud rechecks auth',()=>assert.ok(b.includes('client.auth.getUser()')));
check('PDF export remains available',()=>assert.ok(b.includes('Скачать PDF (файл)')));
check('handoff storage is single use',()=>assert.ok(c.includes('window.sessionStorage.removeItem(STORAGE_KEY)')));
check('no cloud data serialized into URL',()=>assert.ok(!a.includes('processId=') && !a.includes('JSON.stringify(steps)')));
check('fixed diagnosis TSX parses',()=>{
 const x=ts.transpileModule(a,{fileName:diag,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.Preserve,target:ts.ScriptTarget.ES2022}});
 assert.equal((x.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
});
const js=ts.transpileModule(c,{fileName:helper,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {saveScenarioHandoff,takeScenarioHandoff}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const storage=new Map();const previous=globalThis.window;
globalThis.window={sessionStorage:{getItem(k){return storage.get(k)||null},setItem(k,v){storage.set(k,v)},removeItem(k){storage.delete(k)}}};
try {
 const stages=[{id:'a',name:'Получение заявки',workMinutes:5,waitMinutes:2},{id:'b',name:'Проверка заявки',workMinutes:10,waitMinutes:26},{id:'c',name:'Согласование',workMinutes:8,waitMinutes:5},{id:'d',name:'Выдача ответа',workMinutes:5,waitMinutes:4}];
 const base=stages.reduce((sum,s)=>sum+s.workMinutes+s.waitMinutes,0);
 check('demo baseline: 65 minutes',()=>assert.equal(base,65));
 saveScenarioHandoff({source:'demo',processName:'Тест',stages,stageId:'b',reductionPercent:50});
 const first=takeScenarioHandoff();
 check('first visit targets main bottleneck',()=>assert.equal(first?.stageId,'b'));
 check('first visit result: 52 minutes',()=>assert.equal(base-stages.find(s=>s.id===first.stageId).waitMinutes*first.reductionPercent/100,52));
 check('handoff consumed after first visit',()=>assert.equal(takeScenarioHandoff(),null));
 saveScenarioHandoff({source:'demo',processName:'Тест',stages,stageId:'c',reductionPercent:50});
 const second=takeScenarioHandoff();
 check('second visit targets Согласование',()=>assert.equal(second?.stageId,'c'));
 check('second visit result: 62.5 minutes',()=>assert.equal(base-stages.find(s=>s.id===second.stageId).waitMinutes*second.reductionPercent/100,62.5));
 check('handoff consumed after second visit',()=>assert.equal(takeScenarioHandoff(),null));
} finally {globalThis.window=previous;}
const temp=mkdtempSync(join(tmpdir(),'fx-v181-'));
try {
 for(const file of [diag,scen,helper,installer]){
  const full=join(temp,file);mkdirSync(join(temp,file.split('/').slice(0,-1).join('/')),{recursive:true});copyFileSync(resolve(file),full);
 }
 const before=readFileSync(join(temp,diag),'utf8');
 const output=execFileSync(process.execPath,[join(temp,installer)],{cwd:temp,encoding:'utf8'});
 check('installer repeat is idempotent',()=>assert.ok(output.includes('already fixed')));
 check('repeat installer leaves source unchanged',()=>assert.equal(readFileSync(join(temp,diag),'utf8'),before));
} finally{rmSync(temp,{recursive:true,force:true})}
console.log(`All ${checks} v1.8.1 checks passed.`);
