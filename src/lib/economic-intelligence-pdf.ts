/** Russian-language standalone PDF for Friction X-Ray v2.2, calculations are hypothetical. */
import type { EconomicResult } from "@/lib/economic-intelligence";
const fmt = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);
const safe = (s: string) => String(s).slice(0, 220);
const cell = (value: string, extra: Record<string, unknown> = {}) => ({ text: value, margin: [5, 6, 5, 6], ...extra });
export function createEconomicPdfDefinition(x: EconomicResult) {
  const heading = { bold: true, fillColor: "#E5F5F9", color: "#13536A" };
  const rows = (values: Array<[string,string]>) => ({
    table: { widths: ["*", 160], body: values.map(([a,b]) => [cell(a),cell(b)]) }, layout: "lightHorizontalLines",
  });
  return {
    info: { title: "Friction X-Ray — экономическая оценка v2.2", author: "Friction X-Ray" },
    pageSize: "A4", pageMargins: [42, 47, 42, 45],
    defaultStyle: { font: "Roboto", fontSize: 9, color: "#142238", lineHeight: 1.25 },
    styles: {
      title: { fontSize: 19, bold: true, color: "#0C2338", margin: [0, 0, 0, 7] },
      kicker: { fontSize: 9, color: "#447B8B", margin: [0, 0, 0, 14] },
      section: { fontSize: 12, bold: true, color: "#13536A", margin: [0, 14, 0, 7] },
      note: { fontSize: 8, color: "#526479", margin: [0, 8, 0, 0] },
    },
    footer: (page: number, total: number) => ({ text: `Friction X-Ray · Academic Edition · v2.2 · ${page}/${total}`, fontSize: 8, color: "#64748B", alignment: "center" }),
    content: [
      { text: "FRICTION X-RAY", style: "title" },
      { text: "Экономический эффект: расчётный сценарий, не подтверждённая прибыль", style: "kicker" },
      { text: `Процесс: ${safe(x.processName)}`, bold: true },
      { text: `Источник: ${x.origin === "demo" ? "СИНТЕТИЧЕСКОЕ ДЕМО" : "PostgreSQL: данные выбранного пользователя"}` },
      { text: `База длительностей: ${x.basis === "observed" ? "средние значения CSV" : "плановые оценки"}; целевой этап: ${safe(x.stageName)}` },
      { text: "1. Время выполнения и ожидания", style: "section" },
      rows([
        ["Длительность цикла до / после", `${fmt(x.baselineCycleMinutes)} / ${fmt(x.afterCycleMinutes)} мин`],
        ["Сокращение ожидания", `${fmt(x.waitReductionPercent)}% → ${fmt(x.waitMinutesSavedPerCase)} мин на заявку`],
        ["Сокращение активной работы", `${fmt(x.workReductionPercent)}% → ${fmt(x.workMinutesSavedPerCase)} мин на заявку`],
        ["Расчётная доля сокращения цикла", `${fmt(x.cycleImprovementPercent)}%`],
        ["Сокращение времени прохождения заявок в месяц", `${fmt(x.monthlyCycleHoursSaved)} ч — не трудозатраты`],
        ["Высвобождаемая рабочая ёмкость в месяц", `${fmt(x.monthlyWorkCapacityHours)} ч — не доказанная экономия оплаты труда`],
      ]),
      { text: "2. Допущения экономического расчёта", style: "section" },
      rows([
        ["Количество заявок в месяц", `${fmt(x.monthlyCases)}`],
        ["Условная стоимость часа работы", `${fmt(x.hourlyLaborCostRub)} ₽/ч`],
        ["Доля реализуемой рабочей ёмкости", `${fmt(x.realizablePercent)}%`],
        ["Потенциально монетизируемые часы", `${fmt(x.monthlyMonetizableWorkHours)} ч/мес`],
        ["Дополнительные текущие расходы", `${fmt(x.monthlyOperatingCostRub)} ₽/мес`],
        ["Разовые затраты на внедрение", `${fmt(x.oneTimeImplementationCostRub)} ₽`],
      ]),
      { text: "3. Расчётный финансовый результат", style: "section" },
      rows([
        ["Оценочная месячная выгода (условная)", `${fmt(x.estimatedGrossMonthlyRub)} ₽`],
        ["Чистый месячный операционный эффект", `${fmt(x.netMonthlyOperatingRub)} ₽`],
        ["Чистый результат первого месяца с внедрением", `${fmt(x.firstMonthNetRub)} ₽`],
        ["12 месяцев: валовая выгода", `${fmt(x.annualGrossRub)} ₽`],
        ["12 месяцев: все затраты", `${fmt(x.annualTotalCostsRub)} ₽`],
        ["12 месяцев: чистый эффект", `${fmt(x.annualNetRub)} ₽`],
        ["ROI за 12 месяцев", x.annualRoiPercent === null ? "н/д: нулевые затраты" : `${fmt(x.annualRoiPercent)}%`],
        ["Расчётная окупаемость", x.paybackMonths === null ? "не достигается при текущем эффекте" : `${fmt(x.paybackMonths)} мес`],
      ]),
      { text: "4. Чувствительность к доле реализации", style: "section" },
      { table: { headerRows: 1, widths: ["*", "*", "*", "*"], body: [
        [cell("Реализация",heading),cell("Выгода/мес",heading),cell("Нетто/мес",heading),cell("Окупаемость",heading)],
        ...x.sensitivity.map(r => [cell(`${fmt(r.realizablePercent)}%`),cell(`${fmt(r.estimatedGrossMonthlyRub)} ₽`),cell(`${fmt(r.netMonthlyOperatingRub)} ₽`),cell(r.paybackMonths === null ? "не достигается" : `${fmt(r.paybackMonths)} мес`)]),
      ] }, layout: "lightHorizontalLines" },
      { text: "Ограничения и методика", style: "section" },
      { text: "Модель предполагает последовательные этапы и неизменный объём заявок. Уменьшение ожидания улучшает время прохождения заявки, но не считается прямой денежной экономией. Денежная выгода рассчитана исключительно из предполагаемого сокращения активной работы, умноженного на объём, стоимость часа и долю реально реализуемого эффекта. Даже такой эффект требует подтверждения изменением расходов или доказанной дополнительной ценностью; до проверки это не факт. CSV содержит средние по журналу, а не причинное доказательство. ROI рассчитан за 12 месяцев: (валовая выгода − все затраты) / все затраты. Срок окупаемости: разовые затраты / положительный месячный чистый операционный эффект. Все расчёты гипотетические; данные демонстрации синтетические. Формирование PDF не меняет PostgreSQL.", style: "note" },
    ],
  };
}

type PdfClient = { addVirtualFileSystem(files: Record<string, string>): void; createPdf(definition: unknown): { download(name: string): void } };
export async function downloadEconomicPdf(result: EconomicResult): Promise<void> {
  const [pdfModule, fontsModule] = await Promise.all([import("pdfmake/build/pdfmake"), import("pdfmake/build/vfs_fonts")]);
  const pdfMake = ((pdfModule as unknown as { default?: PdfClient }).default ?? pdfModule) as PdfClient;
  const candidate = ((fontsModule as unknown as { default?: unknown }).default ?? fontsModule) as { pdfMake?: { vfs?: Record<string, string> }; [key: string]: unknown };
  pdfMake.addVirtualFileSystem(candidate.pdfMake?.vfs ?? candidate as Record<string, string>);
  pdfMake.createPdf(createEconomicPdfDefinition(result)).download("friction-xray-economic-intelligence-v2.2.pdf");
}
