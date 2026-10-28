/** Safe, idempotent integration into existing v1.7 diagnostics & v1.6 Scenario Lab. */
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { resolve, dirname } from "node:path";

const srcDiag = resolve("src/app/bottleneck-lab/page.tsx");
const srcScenario = resolve("src/app/scenario-lab/page.tsx");
const handoff = resolve("src/lib/diagnostic-handoff.ts");
if (![srcDiag, srcScenario, handoff].every(existsSync)) {
  throw new Error("Отсутствуют необходимые файлы v1.7/v1.6/v1.8. Откройте исходную папку friction-xray и распакуйте ZIP.");
}
const oldDiag = readFileSync(srcDiag, "utf8");
const oldScenario = readFileSync(srcScenario, "utf8");
const installedDiag = oldDiag.includes("saveScenarioHandoff") && oldDiag.includes("openInScenarioLab");
const installedScenario = oldScenario.includes("takeScenarioHandoff") && oldScenario.includes("handoffRef");
if (installedDiag && installedScenario) {
  console.log("OK: v1.8 integration already installed. No changes made.");
  process.exit(0);
}
if (installedDiag || installedScenario) {
  throw new Error("Частично установлен v1.8. Не перезаписываем файлы. Сообщите об ошибке.");
}
if (!oldScenario.includes("Скачать PDF (файл)")) {
  throw new Error("Сначала должен быть установлен v1.6 PDF. Ничего не изменено.");
}

function applyPatches(original, patches, name) {
  let result = original;
  for (const [needle, replacement] of patches) {
    if (result.split(needle).length !== 2) {
      throw new Error(`Неожиданный формат ${name}: ${needle.slice(0, 95)}. Ничего не изменено.`);
    }
    result = result.replace(needle, replacement);
  }
  return result;
}

const diagPatches = [
  [
    'import Link from "next/link";',
    'import Link from "next/link";\nimport { useRouter } from "next/navigation";',
  ],
  [
    'import { listCloudProcesses } from "@/lib/cloud-editor";',
    'import { listCloudProcesses } from "@/lib/cloud-editor";\nimport { saveScenarioHandoff } from "@/lib/diagnostic-handoff";',
  ],
  [
    'export default function BottleneckLabPage() {',
    'export default function BottleneckLabPage() {\n  const router = useRouter();',
  ],
  [
    '  const [selectedId, setSelectedId] = useState("");',
    '  const [selectedId, setSelectedId] = useState("");\n  const [analyzedCloudId, setAnalyzedCloudId] = useState("");',
  ],
  [
    '    setSource("demo");\n    setReductionPercent(50);',
    '    setSource("demo");\n    setAnalyzedCloudId("");\n    setReductionPercent(50);',
  ],
  [
    '    setSource("cloud");\n    setShowAll(false);',
    '    setSource("cloud");\n    setAnalyzedCloudId(selected.id);\n    setShowAll(false);',
  ],
  [
    '  function download() {',
    `  function openInScenarioLab(stage: StageDiagnosis) {
    if (stage.waitMinutes <= 0) {
      setNotice("Для выбранного этапа ожидание равно нулю. Выберите этап с задержкой.");
      return;
    }
    try {
      if (source === "cloud") {
        if (!analyzedCloudId) throw new Error("Не найден ID проанализированного процесса. Загрузите копию ещё раз.");
        saveScenarioHandoff({ source: "cloud", processId: analyzedCloudId, stageId: stage.id, reductionPercent });
      } else {
        saveScenarioHandoff({ source: "demo", processName, stages: steps.map((s) => ({ ...s })), stageId: stage.id, reductionPercent });
      }
      router.push("/scenario-lab");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось открыть лабораторию сценариев.");
    }
  }

  function download() {`,
  ],
  [
    '        </div>}\n      </section>\n\n      <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5">\n        <div className="flex flex-wrap items-center justify-between gap-3">',
    `        </div>}
        {diagnosis.topBottleneck && <button type="button" className="mt-4 rounded-xl border border-cyan-400/40 px-4 py-2.5 text-sm font-semibold text-cyan-200 hover:bg-cyan-400/10"
          onClick={() => openInScenarioLab(diagnosis.topBottleneck!)}>
          Проверить главный узкий этап в лаборатории сценариев →
        </button>}
      </section>

      <section className="mt-5 rounded-2xl border border-white/10 bg-[#111b2d] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">`,
  ],
  [
    '<th className="px-2 py-3">Влияние</th>',
    '<th className="px-2 py-3">Влияние</th><th className="px-2 py-3">Действие</th>',
  ],
  [
    '<td className="px-2 py-3">{fmt(s.hypotheticalImprovementPercent)}%</td>',
    '<td className="px-2 py-3">{fmt(s.hypotheticalImprovementPercent)}%</td><td className="px-2 py-3"><button type="button" className="rounded-lg border border-cyan-400/40 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/10 disabled:opacity-30" disabled={s.waitMinutes <= 0} onClick={() => openInScenarioLab(s)}>Смоделировать →</button></td>',
  ],
];

const scenarioPatches = [
  [
    'import { useMemo, useState, type ChangeEvent } from "react";',
    'import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";',
  ],
  [
    'import { listCloudProcesses } from "@/lib/cloud-editor";',
    'import { listCloudProcesses } from "@/lib/cloud-editor";\nimport { takeScenarioHandoff, type ScenarioHandoff } from "@/lib/diagnostic-handoff";',
  ],
  [
    '  const [nextStageNo, setNextStageNo] = useState(3);',
    '  const [nextStageNo, setNextStageNo] = useState(3);\n  const handoffRef = useRef<ScenarioHandoff | null | undefined>(undefined);',
  ],
  [
    '  function resetDemo() {',
    `  useEffect(() => {
    // Preserve payload across React StrictMode's development effect replay.
    if (handoffRef.current === undefined) handoffRef.current = takeScenarioHandoff();
    const transfer = handoffRef.current;
    if (!transfer) return;
    let active = true;
    if (transfer.source === "demo") {
      setSteps(transfer.stages.map((s) => ({ ...s })));
      setProcessName(transfer.processName);
      setSource("demo");
      setStageId(transfer.stageId);
      setWaitReduction(transfer.reductionPercent);
      setWorkReduction(0);
      setRealizablePercent(0);
      setOperatingCost(0);
      setOneTimeCost(0);
      setNextStageNo(transfer.stages.length + 1);
      setNotice("Этап передан из диагностики. Синтетические данные, без записи в PostgreSQL.");
    } else {
      const cloudTransfer = transfer;
      const loadAuthorizedCopy = async () => {
        setLoading(true);
        setNotice("Проверяем доступ и заново читаем процесс через Supabase RLS...");
        try {
          const client = createClient();
          const { data: { user }, error } = await client.auth.getUser();
          if (error) throw error;
          if (!user) throw new Error("Необходимо войти в Supabase для повторного чтения процесса.");
          const processes = await listCloudProcesses(client);
          if (!active) return;
          const selected = processes.find((p) => p.id === cloudTransfer.processId);
          if (!selected?.steps?.length) throw new Error("Процесс больше не доступен этому пользователю или не содержит этапов.");
          if (!selected.steps.some((s) => s.id === cloudTransfer.stageId)) {
            throw new Error("Выбранный этап изменился или был удалён. Вернитесь в диагностику.");
          }
          setCloud(processes);
          setCloudId(selected.id);
          setSteps(selected.steps.map((s) => ({ ...s })));
          setProcessName(selected.name);
          setSource("cloud");
          setStageId(cloudTransfer.stageId);
          setWaitReduction(cloudTransfer.reductionPercent);
          setWorkReduction(0);
          setRealizablePercent(0);
          setOperatingCost(0);
          setOneTimeCost(0);
          setNextStageNo(selected.steps.length + 1);
          setNotice("Связанный сценарий загружен из PostgreSQL с повторной проверкой прав. Это только локальная копия; CSV-журнал не используется.");
        } catch (error) {
          if (active) setNotice(error instanceof Error ? "Передача отклонена: " + error.message : "Не удалось загрузить сценарий.");
        } finally {
          if (active) setLoading(false);
        }
      };
      void loadAuthorizedCopy();
    }
    return () => { active = false; };
  }, []);

  function resetDemo() {`,
  ],
];

const updatedDiag = applyPatches(oldDiag, diagPatches, "bottleneck-lab");
const updatedScenario = applyPatches(oldScenario, scenarioPatches, "scenario-lab");
// All patch anchors and checks must succeed before *either* source is changed.
const backupDir = resolve("docs/backup-v1.8");
mkdirSync(backupDir, { recursive: true });
const backupDiag = resolve(backupDir, "bottleneck-before-integration.tsx");
const backupScenario = resolve(backupDir, "scenario-before-integration.tsx");
if (!existsSync(backupDiag)) writeFileSync(backupDiag, oldDiag, "utf8");
if (!existsSync(backupScenario)) writeFileSync(backupScenario, oldScenario, "utf8");
const tempDiag = srcDiag + ".v18-tmp";
const tempScenario = srcScenario + ".v18-tmp";
try {
  writeFileSync(tempDiag, updatedDiag, "utf8");
  writeFileSync(tempScenario, updatedScenario, "utf8");
  renameSync(tempDiag, srcDiag);
  renameSync(tempScenario, srcScenario);
} catch (error) {
  // Restore originals when any write/rename fails.
  writeFileSync(srcDiag, oldDiag, "utf8");
  writeFileSync(srcScenario, oldScenario, "utf8");
  throw error;
}
console.log("OK: v1.8 connected diagnosis → Scenario Lab with safe, single-tab handoff.");
console.log("Backups: docs/backup-v1.8/ . Existing PDF export preserved.");
