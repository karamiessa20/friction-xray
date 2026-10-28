import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, renameSync } from "node:fs";
import { dirname, resolve } from "node:path";

const filename = resolve("src/app/scenario-lab/page.tsx");
const helper = resolve("src/lib/scenario-pdf.ts");
const declaration = resolve("src/types/pdfmake-browser.d.ts");
if (!existsSync(filename) || !existsSync(helper) || !existsSync(declaration)) {
  throw new Error("v1.6 files are missing. Extract ZIP to the friction-xray project root first.");
}
let page = readFileSync(filename, "utf8");
if (page.includes("downloadScenarioPdf") && page.includes("Скачать PDF (файл)")) {
  console.log("v1.6 PDF export is already installed. No changes made.");
  process.exit(0);
}
const edits = [
  [
    'import { listCloudProcesses } from "@/lib/cloud-editor";',
    'import { listCloudProcesses } from "@/lib/cloud-editor";\nimport { downloadScenarioPdf } from "@/lib/scenario-pdf";',
  ],
  [
    '  const [loading, setLoading] = useState(false);',
    '  const [loading, setLoading] = useState(false);\n  const [pdfLoading, setPdfLoading] = useState(false);',
  ],
  [
    '  function exportReport() {',
    `  async function exportPdf() {
    if (!result || pdfLoading) return;
    setPdfLoading(true);
    setNotice("Формируем PDF-файл...");
    try {
      await downloadScenarioPdf({
        processName,
        source,
        targetStage: steps.find((s) => s.id === chosenId)?.name ?? "",
        waitReductionPercent: waitReduction,
        workReductionPercent: workReduction,
        monthlyCases,
        baselineMinutes: result.baselineCycleMinutes,
        optimizedMinutes: result.optimizedCycleMinutes,
        reductionPercent: result.reductionPercent,
        monthlyWaitingHoursAvoided: result.monthlyWaitingHoursAvoided,
        estimatedNetMonthlyBenefitRub: result.estimatedNetMonthlyBenefitRub,
        stages: steps.map((s) => ({ name: s.name, workMinutes: s.workMinutes, waitMinutes: s.waitMinutes })),
        comparisons: variations.filter((v) => v.data !== null).map((v) => ({
          waitReductionPercent: v.percent,
          cycleMinutes: v.data!.optimizedCycleMinutes,
          reductionPercent: v.data!.reductionPercent,
        })),
      });
      setNotice("PDF подготовлен. Проверьте папку загрузок браузера.");
    } catch (e) {
      setNotice(e instanceof Error ? "Ошибка создания PDF: " + e.message : "Ошибка создания PDF. Проверьте браузер.");
    } finally {
      setPdfLoading(false);
    }
  }

  function exportReport() {`,
  ],
  [
    '<button type="button" className={button} onClick={() => window.print()}>Печать / PDF</button>',
    '<button type="button" className={button} onClick={() => void exportPdf()} disabled={pdfLoading}>{pdfLoading ? "Формирование PDF..." : "Скачать PDF (файл)"}</button>\n          <button type="button" className={button} onClick={() => window.print()}>Печать через браузер</button>',
  ],
];
for (const [needle] of edits) {
  if (page.split(needle).length !== 2) {
    throw new Error(`Cannot safely patch Scenario Lab: expected unique marker not found: ${needle.slice(0, 100)}`);
  }
}
const backup = resolve("docs/backup-v1.5/page-before-pdf-fix.tsx");
mkdirSync(dirname(backup), { recursive: true });
if (!existsSync(backup)) copyFileSync(filename, backup);
for (const [needle, replacement] of edits) page = page.replace(needle, replacement);
// Catch accidental malformed template-generation delimiters before writing.

const tmp = filename + ".tmp";
writeFileSync(tmp, page, "utf8");
renameSync(tmp, filename);
console.log("v1.6 PDF button installed; original saved to docs/backup-v1.5/page-before-pdf-fix.tsx");
