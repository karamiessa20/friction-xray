/**
 * Friction X-Ray v1.6: direct PDF export independent of the browser print dialog.
 * All text and figures come from the current client-side simulation; no database writes.
 * Requires pdfmake@0.2.23 (which bundles Roboto with Cyrillic support via VFS).
 */

export type ScenarioPdfStage = {
  name: string;
  workMinutes: number;
  waitMinutes: number;
};

export type ScenarioPdfComparison = {
  waitReductionPercent: number;
  cycleMinutes: number;
  reductionPercent: number;
};

export type ScenarioPdfData = {
  processName: string;
  source: "demo" | "cloud";
  targetStage: string;
  waitReductionPercent: number;
  workReductionPercent: number;
  monthlyCases: number;
  baselineMinutes: number;
  optimizedMinutes: number;
  reductionPercent: number;
  monthlyWaitingHoursAvoided: number;
  estimatedNetMonthlyBenefitRub: number;
  stages: ScenarioPdfStage[];
  comparisons: ScenarioPdfComparison[];
};

const formatNumber = (n: number): string =>
  new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);

function safeText(v: string): string {
  return String(v).slice(0, 240);
}

function cell(value: string, options: Record<string, unknown> = {}) {
  return { text: value, margin: [5, 6, 5, 6], ...options };
}

// Pure definition: can be tested without loading the PDF library or using the DOM.
export function createScenarioPdfDefinition(data: ScenarioPdfData) {
  const sourceLabel = data.source === "demo"
    ? "Синтетический демонстрационный пример"
    : "Локальная копия этапов из PostgreSQL (не журнал CSV)";

  return {
    info: {
      title: "Friction X-Ray — отчёт по сценариям",
      author: "Friction X-Ray",
      subject: "Моделирование оптимизации бизнес-процессов",
    },
    pageSize: "A4",
    pageMargins: [42, 44, 42, 48],
    defaultStyle: { font: "Roboto", fontSize: 10, color: "#142236", lineHeight: 1.25 },
    styles: {
      title: { fontSize: 20, bold: true, color: "#0F172A", margin: [0, 0, 0, 5] },
      subtitle: { fontSize: 10, color: "#64748B", margin: [0, 0, 0, 16] },
      section: { fontSize: 12, bold: true, color: "#0F172A", margin: [0, 16, 0, 8] },
      note: { fontSize: 9, color: "#475569", margin: [0, 8, 0, 0] },
      tableHeader: { fillColor: "#E8F2F9", bold: true, color: "#123B57" },
    },
    footer: (currentPage: number, pageCount: number) => ({
      text: `Friction X-Ray · ${currentPage} / ${pageCount}`,
      alignment: "center",
      fontSize: 8,
      color: "#64748B",
      margin: [0, 12, 0, 0],
    }),
    content: [
      { text: "FRICTION X-RAY", style: "title" },
      { text: "Отчёт по моделированию сценариев · v1.6", style: "subtitle" },
      { text: `Процесс: ${safeText(data.processName)}`, bold: true, margin: [0, 0, 0, 6] },
      { text: `Источник: ${sourceLabel}`, color: "#475569", fontSize: 9 },
      { text: `Этап оптимизации: ${safeText(data.targetStage)}`, margin: [0, 7, 0, 0] },
      { text: `Сокращение ожидания: ${formatNumber(data.waitReductionPercent)}%   ·   Сокращение работы: ${formatNumber(data.workReductionPercent)}%` },
      { text: "Результаты текущего сценария", style: "section" },
      {
        table: {
          widths: ["*", "*", "*"],
          body: [
            [cell("Цикл до", { style: "tableHeader" }), cell("Цикл после", { style: "tableHeader" }), cell("Сокращение цикла", { style: "tableHeader" })],
            [cell(`${formatNumber(data.baselineMinutes)} мин`, { bold: true }), cell(`${formatNumber(data.optimizedMinutes)} мин`, { bold: true }), cell(`${formatNumber(data.reductionPercent)}%`, { bold: true })],
          ],
        },
        layout: "lightHorizontalLines",
      },
      { text: `Заявок в месяц (прогноз): ${formatNumber(data.monthlyCases)}` },
      { text: `Избежанные часы ожидания в месяц: ${formatNumber(data.monthlyWaitingHoursAvoided)} ч` },
      { text: `Расчётный чистый денежный эффект в месяц: ${formatNumber(data.estimatedNetMonthlyBenefitRub)} ₽` },
      { text: "Сравнение пяти сценариев", style: "section" },
      {
        table: {
          headerRows: 1,
          widths: ["*", "*", "*"],
          body: [
            [cell("Сокращение ожидания", { style: "tableHeader" }), cell("Цикл после", { style: "tableHeader" }), cell("Эффект", { style: "tableHeader" })],
            ...data.comparisons.map((item) => [
              cell(`${formatNumber(item.waitReductionPercent)}%`),
              cell(`${formatNumber(item.cycleMinutes)} мин`),
              cell(`${formatNumber(item.reductionPercent)}%`),
            ]),
          ],
        },
        layout: "lightHorizontalLines",
      },
      { text: "Исходные этапы", style: "section" },
      {
        table: {
          headerRows: 1,
          widths: ["*", 90, 90],
          body: [
            [cell("Этап", { style: "tableHeader" }), cell("Работа, мин", { style: "tableHeader" }), cell("Ожидание, мин", { style: "tableHeader" })],
            ...data.stages.map((stage) => [
              cell(safeText(stage.name)),
              cell(formatNumber(stage.workMinutes)),
              cell(formatNumber(stage.waitMinutes)),
            ]),
          ],
        },
        layout: "lightHorizontalLines",
      },
      { text: "Ограничения и допущения", style: "section" },
      {
        text: "Модель предполагает последовательное выполнение этапов. Результат сценария — прогноз, а не подтверждённый эффект внедрения. Сокращение ожидания само по себе не является денежной экономией. При использовании данных PostgreSQL этапы скопированы только для анализа; база данных не изменяется.",
        style: "note",
      },
    ],
  };
}

type BrowserPdfMake = {
  addVirtualFileSystem(files: Record<string, string>): void;
  createPdf(documentDefinition: unknown): { download(fileName: string): void };
};

export async function downloadScenarioPdf(data: ScenarioPdfData): Promise<void> {
  // Load the large library only when the user explicitly clicks PDF download.
  // pdfmake 0.2.23 includes a Cyrillic-capable Roboto font in vfs_fonts.
  const [pdfMakeModule, fontsModule] = await Promise.all([
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/vfs_fonts"),
  ]);
  const pdfMake = ((pdfMakeModule as unknown as { default?: BrowserPdfMake }).default ?? pdfMakeModule) as BrowserPdfMake;
  const fontCandidates = ((fontsModule as unknown as { default?: unknown }).default ?? fontsModule) as {
    pdfMake?: { vfs?: Record<string, string> };
    [key: string]: unknown;
  };
  const fonts = fontCandidates.pdfMake?.vfs ?? fontCandidates as Record<string, string>;
  pdfMake.addVirtualFileSystem(fonts);
  pdfMake.createPdf(createScenarioPdfDefinition(data)).download("friction-xray-scenario-report.pdf");
}
