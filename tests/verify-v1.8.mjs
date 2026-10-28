import { strict as assert } from 'node:assert';
import { readFileSync, existsSync, cpSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const ts = createRequire(import.meta.url)('typescript');
const root = process.cwd();
const paths = [
  'src/lib/diagnostic-handoff.ts', 'src/app/bottleneck-lab/page.tsx',
  'src/app/scenario-lab/page.tsx', 'scripts/install-v1.8-workflow.mjs',
];
let count = 0;
function test(name, fn) { fn(); console.log(`PASS ${++count}: ${name}`); }
for (const path of paths) test(`file exists: ${path}`, () => assert.ok(existsSync(resolve(path))));
const read = path => readFileSync(resolve(path), 'utf8');
for (const path of paths.slice(0,3)) test(`TypeScript syntax: ${path}`, () => {
  const d = ts.transpileModule(read(path), {fileName:path,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.Preserve,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).diagnostics ?? [];
  assert.equal(d.filter(x=>x.category===ts.DiagnosticCategory.Error).length,0, d.map(x=>ts.flattenDiagnosticMessageText(x.messageText, '\n')).join('\n'));
});
const js = ts.transpileModule(read(paths[0]), { compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022} }).outputText;
const {buildHandoff,validateHandoff,saveScenarioHandoff,takeScenarioHandoff} = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const now = 1782648000000;
const stages = [
  {id:'a',name:'Получение заявки',workMinutes:5,waitMinutes:2},
  {id:'b',name:'Проверка заявки',workMinutes:10,waitMinutes:26},
  {id:'c',name:'Согласование',workMinutes:8,waitMinutes:5},
  {id:'d',name:'Выдача ответа',workMinutes:5,waitMinutes:4},
];
const demo = {source:'demo',processName:'Тестовая заявка',stages,stageId:'b',reductionPercent:50};
const cloud = {source:'cloud',processId:'test-process-uuid',stageId:'b',reductionPercent:50};
test('demo payload accepts synthetic stage',()=>assert.equal(buildHandoff(demo,now).stageId,'b'));
test('cloud payload contains only ID and scenario metadata',()=>{
  const v=buildHandoff(cloud,now);assert.equal(v.source,'cloud');assert.ok(!('stages' in v));assert.ok(!('processName' in v));
});
test('reject demo target not among steps',()=>assert.throws(()=>buildHandoff({...demo,stageId:'unknown'},now)));
test('reject duplicate stage IDs',()=>assert.throws(()=>buildHandoff({...demo,stages:[stages[0],stages[0]]},now)));
test('reject negative stage wait',()=>assert.throws(()=>buildHandoff({...demo,stages:[{...stages[0],waitMinutes:-5}]},now)));
test('reject NaN stage duration',()=>assert.throws(()=>buildHandoff({...demo,stages:[{...stages[0],workMinutes:NaN}]},now)));
test('reject 0 stages',()=>assert.throws(()=>buildHandoff({...demo,stages:[]},now)));
test('reject excessive synthetic stage count',()=>assert.throws(()=>buildHandoff({...demo,stages:Array.from({length:9},(_,i)=>({...stages[0],id:String(i)}))},now)));
test('reject negative percent',()=>assert.throws(()=>buildHandoff({...cloud,reductionPercent:-1},now)));
test('reject >100 percent',()=>assert.throws(()=>buildHandoff({...cloud,reductionPercent:105},now)));
test('reject non-integer percent',()=>assert.throws(()=>buildHandoff({...cloud,reductionPercent:23.5},now)));
test('accept 0 and 100 percent',()=>{
  assert.equal(buildHandoff({...cloud,reductionPercent:0},now).reductionPercent,0);
  assert.equal(buildHandoff({...cloud,reductionPercent:100},now).reductionPercent,100);
});
test('reject cloud stage payload accidentally leaked',()=>assert.equal(validateHandoff({...buildHandoff(cloud,now),stages},now),null));
test('reject expired handoff >5 minutes',()=>assert.equal(validateHandoff(buildHandoff(demo,now),now+300001),null));
test('reject far-future handoff',()=>assert.equal(validateHandoff(buildHandoff(demo,now+35000),now),null));
test('reject unrecognized payload version',()=>assert.equal(validateHandoff({...buildHandoff(demo,now),version:2},now),null));
test('parsed payload is copied, not aliased to caller object',()=>{
  const item=buildHandoff(demo,now);assert.notEqual(item.stages[0], stages[0]);
});
const memory=new Map();
const oldWindow=globalThis.window;
globalThis.window={sessionStorage:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)}};
try {
  test('single-use storage retrieves a cloud handoff',()=>{
    saveScenarioHandoff(cloud);
    assert.equal(takeScenarioHandoff()?.processId,cloud.processId);
    assert.equal(takeScenarioHandoff(),null);
  });
  test('session payload never includes cloud stages or name',()=>{
    saveScenarioHandoff(cloud);
    const saved=[...memory.values()][0];assert.ok(!saved.includes('Получение заявки'));assert.ok(!saved.includes('Тестовая заявка'));
    takeScenarioHandoff();
  });
  test('malformed storage is silently rejected and deleted',()=>{
    memory.set('friction-xray:diagnostic-scenario:v1','{broken');assert.equal(takeScenarioHandoff(),null);assert.equal(memory.size,0);
  });
  test('oversized storage payload rejected and deleted',()=>{
    memory.set('friction-xray:diagnostic-scenario:v1','x'.repeat(12001));assert.equal(takeScenarioHandoff(),null);assert.equal(memory.size,0);
  });
} finally {globalThis.window=oldWindow;}
const diag=read(paths[1]);const scen=read(paths[2]);
test('diagnosis offers main handoff',()=>assert.ok(diag.includes('Проверить главный узкий этап в лаборатории')));
test('diagnosis offers each stage action',()=>assert.ok(diag.includes('onClick={() => openInScenarioLab(s)}')));
test('diagnosis stores copied cloud process ID, not selected menu ID',()=>assert.ok(diag.includes('processId: analyzedCloudId')));
test('scenario validates cloud user and rereads RLS data',()=>assert.ok(scen.includes('client.auth.getUser()') && scen.includes('listCloudProcesses(client)') && scen.includes('p.id === cloudTransfer.processId')));
test('scenario verifies selected stage still exists',()=>assert.ok(scen.includes('s.id === cloudTransfer.stageId')));
test('scenario carries over wait reduction',()=>assert.ok(scen.includes('setWaitReduction(cloudTransfer.reductionPercent)')));
test('scenario preserves PDF export v1.6',()=>assert.ok(scen.includes('Скачать PDF (файл)') && scen.includes('downloadScenarioPdf')));
test('diagnosis keeps downloadable CSV',()=>assert.ok(diag.includes('Скачать диагностику CSV')));
test('no Supabase write call added in handoff',()=>assert.ok(!/\.insert\(|\.update\(|\.upsert\(|\.delete\(/.test(read(paths[0]))));
test('effect has StrictMode replay guard',()=>assert.ok(scen.includes('handoffRef.current === undefined')));
const tmp=mkdtempSync(join(tmpdir(),'fx-v18-test-'));
try {
  for(const p of paths) { const src=resolve(p),dest=join(tmp,p);mkdirSync(join(tmp,p.split('/').slice(0,-1).join('/')),{recursive:true});cpSync(src,dest,{recursive:false}); }
  // Directories must exist: tests run in a project with the paths above.
  const beforeDiag=readFileSync(join(tmp,paths[1]),'utf8');
  const beforeScenario=readFileSync(join(tmp,paths[2]),'utf8');
  const result=execFileSync(process.execPath,[join(tmp,paths[3])],{cwd:tmp,encoding:'utf8'});
  test('installer is safe on already-integrated project',()=>assert.ok(result.includes('already installed')));
  test('idempotent installer preserves both pages',()=>{
    assert.equal(readFileSync(join(tmp,paths[1]),'utf8'),beforeDiag);
    assert.equal(readFileSync(join(tmp,paths[2]),'utf8'),beforeScenario);
  });
} finally {rmSync(tmp,{force:true,recursive:true});}
console.log(`All ${count} v1.8 checks passed.`);
