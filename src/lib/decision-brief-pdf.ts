/** Direct Russian-language PDF report for Decision Brief v2.0 (no database writes). */
import type { DecisionBrief } from "@/lib/decision-brief";
const fmt = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);
const safe = (s: string) => String(s).slice(0, 200);
const cell = (v: string, extra: Record<string, unknown> = {}) => ({ text: v, margin: [5, 6, 5, 6], ...extra });

export function createDecisionBriefPdfDefinition(brief: DecisionBrief) {
  const { evidence: e, analysis, comparison: c, selected, scenario } = brief;
  const csvExists = c !== null;
  const origin = e.origin === "demo" ? "СИНТЕТИЧЕСКОЕ ДЕМО" : "PostgreSQL: доступный процесс";
  const base = brief.baseline === "observed" ? "CSV: среднее наблюдаемое" : "ПЛАН: оценочная длительность";
  const header = { fillColor: "#E9F2F9", bold: true, color: "#173B55" };
  return {
    info: { title: "Friction X-Ray — аналитическая записка v2.0", author: "Friction X-Ray", subject: "План, события CSV, узкие места и моделирование" },
    pageSize: "A4", pageMargins: [42, 46, 42, 47],
    defaultStyle: { font: "Roboto", fontSize: 9, color: "#142238", lineHeight: 1.25 },
    styles: {
      title: { fontSize: 20, bold: true, color: "#0F172A", margin: [0, 0, 0, 6] },
      caption: { fontSize: 9, color: "#526379", margin: [0, 0, 0, 12] },
      section: { fontSize: 12, bold: true, color: "#173B55", margin: [0, 16, 0, 8] },
      note: { fontSize: 8, color: "#536175", margin: [0, 10, 0, 0] },
    },
    footer: (page: number, total: number) => ({ text: `Friction X-Ray · v2.0 · ${page}/${total}`, alignment: "center", color: "#627286", fontSize: 8 }),
    content: [
      { text: "FRICTION X-RAY", style: "title" },
      { text: "Аналитическая записка — от наблюдений к проверяемому сценарию · v2.0", style: "caption" },
      { text: `Процесс: ${safe(e.processName)}`, bold: true },
      { text: `Источник процесса: ${origin}` },
      { text: csvExists ? `CSV: ${safe(e.datasetName ?? "журнал событий")}; заявок: ${c.caseCount}` : "CSV: недоступен, выводы основаны только на плане" },
      { text: "1. План и зарегистрированные данные", style: "section" },
      { table: { widths: ["*", "*", "*"], body: [
        [cell("План: цикл", header), cell("CSV: средний цикл", header), cell("Отклонение CSV − план", header)],
        [cell(`${fmt(brief.planned.baselineCycleMinutes)} мин`), cell(csvExists ? `${fmt(c.observedTotal)} мин` : "н/д"), cell(csvExists ? `${c.totalDelta > 0 ? "+" : ""}${fmt(c.totalDelta)} мин` : "н/д")],
      ] }, layout: "lightHorizontalLines" },
      { text: "2. Диагностика выбранного источника", style: "section" },
      { text: `База для ранжирования и сценария: ${base}. Полный цикл: ${fmt(analysis.baselineCycleMinutes)} мин, в том числе ожидание ${fmt(analysis.totalWaitMinutes)} мин (${fmt(analysis.waitingPercentOfCycle)}%).` },
      { table: { headerRows: 1, widths: ["*", 65, 70, 70], body: [
        [cell("Этап", header), cell("Работа", header), cell("Ожидание", header), cell("Доля ожид.", header)],
        ...analysis.ranked.map(r => [cell(safe(r.name)), cell(`${fmt(r.workMinutes)} мин`), cell(`${fmt(r.waitMinutes)} мин`), cell(`${fmt(r.waitingSharePercent)}%`)]),
      ] }, layout: "lightHorizontalLines" },
      { text: "3. Проверяемая гипотеза", style: "section" },
      { text: `Выбранный этап: ${safe(selected.name)}. Сокращение ожидания на ${fmt(scenario.reductionPercent)}% — допущение для проверки, не установленный факт.` },
      { table: { widths: ["*", "*", "*"], body: [
        [cell("Цикл до", header), cell("Цикл после", header), cell("Улучшение цикла", header)],
        [cell(`${fmt(analysis.baselineCycleMinutes)} мин`), cell(`${fmt(scenario.afterMinutes)} мин`), cell(`${fmt(scenario.improvementPercent)}%`)],
      ] }, layout: "lightHorizontalLines" },
      { text: "4. Чувствительность к предположению", style: "section" },
      { table: { headerRows: 1, widths: ["*", "*", "*"], body: [
        [cell("Сокращение ожидания", header), cell("Цикл после", header), cell("Улучшение", header)],
        ...brief.alternatives.map(a => [cell(`${fmt(a.reductionPercent)}%`), cell(`${fmt(a.afterMinutes)} мин`), cell(`${fmt(a.improvementPercent)}%`)]),
      ] }, layout: "lightHorizontalLines" },
      ...(c ? [{ text: "5. Отклонения по этапам", style: "section" }, {
        table: { headerRows: 1, widths: ["*", 60, 60, 60], body: [
          [cell("Этап", header), cell("План", header), cell("CSV", header), cell("Δ всего", header)],
          ...c.rows.map(r => [cell(safe(r.name)), cell(fmt(r.plannedTotal)), cell(fmt(r.observedTotal)), cell(fmt(r.totalDelta))]),
        ] }, layout: "lightHorizontalLines",
      }] : []),
      { text: "Методика и ограничения", style: "section" },
      { text: "План — оценочные длительности; CSV — средние времена по записям журнала, а не доказательство причин задержек. Модель предполагает последовательные этапы и отсутствие побочных эффектов. Сокращение ожидания — гипотетическая экономия времени, не денежная прибыль и не подтверждённый результат внедрения. Никаких изменений в PostgreSQL при формировании записки не сохраняется. Синтетические данные не являются фактическими наблюдениями.", style: "note" },
    ],
  };
}

type PdfClient = { addVirtualFileSystem(files: Record<string,string>): void; createPdf(definition: unknown): { download(name: string): void } };
export async function downloadDecisionBriefPdf(brief: DecisionBrief): Promise<void> {
  const [pdfModule, fontsModule] = await Promise.all([import("pdfmake/build/pdfmake"), import("pdfmake/build/vfs_fonts")]);
  const pdfMake = ((pdfModule as unknown as { default?: PdfClient }).default ?? pdfModule) as PdfClient;
  const fontCandidate = ((fontsModule as unknown as { default?: unknown }).default ?? fontsModule) as { pdfMake?: { vfs?: Record<string, string> }; [key: string]: unknown };
  pdfMake.addVirtualFileSystem(fontCandidate.pdfMake?.vfs ?? fontCandidate as Record<string, string>);
  pdfMake.createPdf(createDecisionBriefPdfDefinition(brief)).download("friction-xray-decision-brief-v2.0.pdf");
}
