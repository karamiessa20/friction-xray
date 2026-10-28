import { strict as assert } from "node:assert";
import { readFileSync, existsSync, mkdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const ts = createRequire(import.meta.url)("typescript");

const root = process.cwd();
const file = resolve("src/lib/bottleneck-analysis.ts");
const pagePath = resolve("src/app/bottleneck-lab/page.tsx");
const navPath = resolve("src/components/cloud-shell.tsx");
const installer = resolve("scripts/install-v1.7-navigation.mjs");
let passed = 0;
function check(name, fn) { fn(); console.log(`PASS ${++passed}: ${name}`); }
for (const f of [file, pagePath, navPath, installer]) check(`exists ${f.slice(root.length+1)}`, () => assert.ok(existsSync(f)));
const source = readFileSync(file,"utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { analyzeBottlenecks } = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
const DEMO = [
  { id:"1",name:"Получение",workMinutes:5,waitMinutes:2 },
  { id:"2",name:"Проверка",workMinutes:10,waitMinutes:26 },
  { id:"3",name:"Согласование",workMinutes:8,waitMinutes:5 },
  { id:"4",name:"Ответ",workMinutes:5,waitMinutes:4 },
];
const data = analyzeBottlenecks(DEMO,50);
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, `${a} differs from ${b}`);
check("cycle baseline = 65 minutes",()=>approx(data.baselineCycleMinutes,65));
check("work total = 28 minutes",()=>approx(data.totalWorkMinutes,28));
check("wait total = 37 minutes",()=>approx(data.totalWaitMinutes,37));
check("wait share of cycle = 56.92%",()=>approx(data.waitingPercentOfCycle,37/65*100));
check("main bottleneck is Проверка",()=>assert.equal(data.topBottleneck?.name,"Проверка"));
check("main bottleneck has 26 minutes wait",()=>approx(data.topBottleneck?.waitMinutes,26));
check("half of its wait is 13 minutes saved",()=>approx(data.topBottleneck?.hypotheticalMinutesSaved,13));
check("top stage hypothetical cycle = 52",()=>approx(data.topBottleneck?.hypotheticalCycleMinutes,52));
check("top stage improves full cycle 20%",()=>approx(data.topBottleneck?.hypotheticalImprovementPercent,20));
check("descending wait rank",()=>assert.deepEqual(data.ranked.map(s=>s.waitMinutes),[26,5,4,2]));
check("no mutation of source data",()=>assert.deepEqual(DEMO.map(x=>x.waitMinutes),[2,26,5,4]));
check("0% reduction does not improve cycle",()=>approx(analyzeBottlenecks(DEMO,0).topBottleneck.hypotheticalCycleMinutes,65));
check("100% reduction of main waiting produces 39",()=>approx(analyzeBottlenecks(DEMO,100).topBottleneck.hypotheticalCycleMinutes,39));
check("zero-wait process has no bottleneck",()=>assert.equal(analyzeBottlenecks([{id:"a",name:"a",workMinutes:4,waitMinutes:0}]).topBottleneck,null));
check("all-zero process has 0% shares",()=>assert.equal(analyzeBottlenecks([{id:"a",name:"a",workMinutes:0,waitMinutes:0}]).waitingPercentOfCycle,0));
check("negative wait rejected",()=>assert.equal(analyzeBottlenecks([{id:"a",name:"a",workMinutes:4,waitMinutes:-3}]),null));
check("nonfinite duration rejected",()=>assert.equal(analyzeBottlenecks([{id:"a",name:"a",workMinutes:NaN,waitMinutes:2}]),null));
check("invalid reduction rejected",()=>assert.equal(analyzeBottlenecks(DEMO,120),null));
check("no stages rejected",()=>assert.equal(analyzeBottlenecks([]),null));
const page=readFileSync(pagePath,"utf8");
check("TSX page parses without TypeScript syntax diagnostics",()=>{
  const build=ts.transpileModule(page,{fileName:"page.tsx",reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.Preserve, target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}});
  assert.equal((build.diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,
    ts.formatDiagnosticsWithColorAndContext(build.diagnostics??[],{
      getCurrentDirectory:()=>root, getCanonicalFileName:(x)=>x, getNewLine:()=>"\n"
    }));
});
check("page loads cloud data through existing read-only helper",()=>assert.ok(page.includes('listCloudProcesses(client)')));
check("page has explicit demo and CSV actions",()=>assert.ok(page.includes("Демо (4 этапа)") && page.includes("Скачать диагностику CSV")));
check("page says forecasts not verified effects",()=>assert.ok(page.includes("не доказательство экономического эффекта")));
check("navigation contains the new route",()=>assert.ok(readFileSync(navPath,"utf8").includes('"/bottleneck-lab"')));
// Installer is exercised on a dummy project to prove safety and idempotence.
const temp=mkdtempSync(join(tmpdir(),"fx-v17-nav-"));
try {
  const dest=join(temp,"src/components"); mkdirSync(dest,{recursive:true});
  const mock='const nav = [\n    ["/scenario-lab", "Лаборатория сценариев", "scenario-lab"],\n];\ntype Active = "dashboard" | "scenario-lab";\n';
  const mockPath=join(dest,"cloud-shell.tsx");writeFileSync(mockPath,mock);
  const run=()=>execFileSync(process.execPath,[installer],{cwd:temp,stdio:"pipe"});
  run();
  check("navigation installer adds link and type",()=>{
    const updated=readFileSync(mockPath,"utf8");assert.ok(updated.includes('["/bottleneck-lab", "Диагностика узких мест", "bottleneck-lab"]'));
    assert.ok(updated.includes('| "scenario-lab" | "bottleneck-lab";'));
  });
  const after=readFileSync(mockPath,"utf8");run();
  check("navigation installer is idempotent",()=>assert.equal(readFileSync(mockPath,"utf8"),after));
  check("navigation installer creates backup",()=>assert.equal(readFileSync(join(temp,"docs/backup-v1.7/cloud-shell-before-v1.7.tsx"),"utf8"),mock));
} finally {rmSync(temp,{recursive:true,force:true});}
console.log(`All ${passed} v1.7 checks passed.`);
