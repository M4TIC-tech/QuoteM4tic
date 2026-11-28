import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { mkdir, open, unlink } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { RenderQuoteInput, type QuoteData, type RenderQuoteOutput } from "@quotem4tic/core";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { type ActiveConfig, type ExtractionFieldValue, getServiceConfig, loadActiveConfig, loadExtractionSchema, requireBranding, resolveOutputDirectory, resolveWorkbookPath } from "@quotem4tic/core/config";

const amount = new Intl.NumberFormat("it-IT", {
  useGrouping: true,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const percent = new Intl.NumberFormat("it-IT", { style: "percent", maximumFractionDigits: 2 });
const quantity = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 20, useGrouping: true });
const localDate = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

async function readIvaRate(active: ActiveConfig): Promise<number> {
  const workbookPath = resolveWorkbookPath(active);
  const ivaRateCell = active.outputCells.ivaRate;
  if (!ivaRateCell) {
    throw new Error("config/active.json manca outputCells.ivaRate.");
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(workbookPath);
  const sheet = workbook.getWorksheet(ivaRateCell.sheet);
  if (!sheet) {
    throw new Error(`Foglio "${ivaRateCell.sheet}" non trovato nel workbook.`);
  }
  const value = sheet.getCell(ivaRateCell.cell).value;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`ivaRate non numerica in ${ivaRateCell.sheet}!${ivaRateCell.cell}.`);
  }
  return value;
}

function slugify(cliente: string): string {
  return cliente.normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-").slice(0, 72).replace(/^-|-$/g, "") || "cliente";
}

function drawQuote(document: PDFKit.PDFDocument, quote: QuoteData, cliente: string, date: string, ivaLabel: string, serviceConfig: ExtractionFieldValue, branding: ActiveConfig["branding"]): void {
  const left = 54;
  const right = document.page.width - left;
  const width = right - left;
  const ink = "#233B53";
  const muted = "#566372";
  const line = "#CFD8E1";
  const bold = "Helvetica-Bold";
  const regular = "Helvetica";

  document.font(bold).fontSize(24).fillColor(ink).text(branding.company, left, 62);
  document.font(regular).fontSize(10).fillColor(muted)
    .text(branding.tagline, left, 96)
    .text(branding.location, left, 112);
  document.lineWidth(0.7).strokeColor(line).moveTo(left, 139).lineTo(right, 139).stroke();

  document.font(bold).fontSize(14).fillColor(ink)
    .text(`Preventivo per: ${cliente}`, left, 160, { width: 296, height: 54, ellipsis: true });
  const meta = { width: 174, align: "right" as const, height: 27, ellipsis: true };
  document.font(regular).fontSize(10).fillColor(muted)
    .text(`Data: ${date}`, right - meta.width, 160, meta)
    .text(`Listino versione: ${quote.listinoVersion}`, right - meta.width, 189, meta);

  const euros = (value: number) => `${amount.format(value)} €`;
  const { imponibile, scontoTier = 0, scontoExtra = 0 } = quote;
  const afterTier = quote.imponibileTier ?? (scontoExtra < 100 ? imponibile / (1 - scontoExtra / 100) : imponibile);
  const beforeDiscounts = quote.imponibilePrimaSconto ?? (scontoTier < 100 ? afterTier / (1 - scontoTier / 100) : quote.prezzoIntervento * quote.passaggi);
  const discountRows: [string, string][] = [];
  if (scontoTier > 0 || scontoExtra > 0) {
    discountRows.push(["Imponibile prima degli sconti", euros(beforeDiscounts)]);
  }
  if (scontoTier > 0) {
    discountRows.push([`Sconto visite settimanali (${percent.format(scontoTier / 100)})`, euros(afterTier - beforeDiscounts)]);
  }
  if (scontoExtra > 0) {
    discountRows.push([`Sconto extra (${percent.format(scontoExtra / 100)})`, euros(imponibile - afterTier)]);
  }
  const rows = [
    ["Servizio", serviceConfig.label],
    ["Superficie", `${quantity.format(quote.mq)} mq`],
    ["Frequenza", serviceConfig.visitsPerWeekRule === "notApplicable" ? "Intervento singolo" : quote.visitsPerWeek === undefined ? "—" : `${quote.visitsPerWeek} visite/settimana`],
    ["Prezzo per intervento", euros(quote.prezzoIntervento)],
    ["Passaggi mensili", quantity.format(quote.passaggi)],
    ...discountRows,
    ["Imponibile netto", euros(quote.imponibile)],
    [ivaLabel, euros(quote.iva)],
  ];
  const rowHeight = 34;
  const padding = 14;
  let y = 233;
  const valueColumn = { width: width - padding * 2, align: "right" as const };
  document.rect(left, y, width, rowHeight).fill(ink);
  document.font(bold).fontSize(10).fillColor("#FFFFFF")
    .text("Riepilogo", left + padding, y + 12)
    .text("Valore", left + padding, y + 12, valueColumn);

  document.font(regular).fontSize(11);
  for (const [index, [label, value]] of rows.entries()) {
    y += rowHeight;
    if (index % 2 === 0) document.rect(left, y, width, rowHeight).fill("#F5F7F9");
    document.fillColor(ink).text(label, left + padding, y + 12)
      .text(value, left + padding, y + 12, valueColumn);
  }

  y += rowHeight;
  document.rect(left, y, width, 44).fill("#E8EBEF");
  document.font(bold).fontSize(14).fillColor(ink)
    .text("Totale", left + padding, y + 14)
    .text(euros(quote.totale), left + padding, y + 14, valueColumn);

  const footerY = document.page.height - document.page.margins.bottom - 28;
  document.strokeColor(line).moveTo(left, footerY).lineTo(right, footerY).stroke();
  document.font(regular).fontSize(8).fillColor(muted)
    .text("Preventivo valido 30 giorni. I prezzi si intendono IVA inclusa.", left, footerY + 9, { width });
}

export async function renderQuote(input: RenderQuoteInput): Promise<RenderQuoteOutput> {
  try {
    const { quoteData, outputPath } = RenderQuoteInput.parse(input);
    const cliente = quoteData.cliente?.trim() || "Cliente";
    const today = localDate.format(new Date());
    const date = quoteData.data?.trim() || today;
    const fileDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today;
    const active = await loadActiveConfig();
    const branding = requireBranding(active);
    const outputDir = resolveOutputDirectory(active);
    if (outputPath === undefined) mkdirSync(outputDir, { recursive: true });
    const pdfPath = outputPath === undefined
      ? join(outputDir, `preventivo-${slugify(cliente)}-${fileDate}-${randomUUID().slice(0, 8)}.pdf`)
      : resolve(outputPath);

    const schema = await loadExtractionSchema(active);
    const serviceConfig = getServiceConfig(schema, quoteData.service);
    if (!serviceConfig) {
      throw new Error(`Servizio "${quoteData.service}" non trovato nello schema di estrazione.`);
    }
    const ivaRate = await readIvaRate(active);
    const ivaLabel = `IVA (${(ivaRate * 100).toFixed(0)}%)`;
    const document = new PDFDocument({
      size: "A4",
      layout: "portrait",
      margin: 48,
      info: { Title: `${branding.documentTitle} ${branding.company}`, Author: branding.company },
    });
    drawQuote(document, quoteData, cliente, date, ivaLabel, serviceConfig, branding);
    document.end();

    // Completa il PDF in memoria e crea il file in esclusiva per evitare sovrascritture.
    const chunks: Buffer[] = [];
    for await (const chunk of document) chunks.push(chunk);
    await mkdir(dirname(pdfPath), { recursive: true });
    const file = await open(pdfPath, "wx");
    try {
      await file.writeFile(Buffer.concat(chunks));
    } catch (error) {
      await file.close();
      await unlink(pdfPath);
      throw error;
    }
    await file.close();
    return { ok: true, pdfPath };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
