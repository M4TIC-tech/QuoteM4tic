import { randomUUID } from "node:crypto";
import { copyFile, mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CalculateQuoteInput, CalculateQuoteOutput } from "@quotem4tic/core";
import { checkAndUpdateVersion } from "@quotem4tic/core/listino-versioning";
import ExcelJS from "exceljs";
import { ZodError } from "zod";
import { recalcWorkbook } from "./libreoffice.js";
import { type ActiveConfig, getServiceConfig, loadActiveConfig, loadExtractionSchema, requireSheets, resolveWorkbookPath } from "@quotem4tic/core/config";

function worksheet(workbook: ExcelJS.Workbook, name: string): ExcelJS.Worksheet {
  const sheet = workbook.getWorksheet(name);
  if (!sheet) throw new Error(`Foglio ${name} mancante nel workbook configurato.`);
  return sheet;
}

function readListinoVersion(workbook: ExcelJS.Workbook, sheets: ActiveConfig["sheets"]): string {
  const sheet = worksheet(workbook, sheets.listino);
  const value = sheet.getCell("F1").value ?? sheet.getCell("B8").value;
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("listinoVersion mancante o non valida nel foglio Listino.");
  }
  return value;
}

function readResult(sheet: ExcelJS.Worksheet, address: string, field: string): ExcelJS.CellValue {
  const cell = sheet.getCell(address);
  if (!cell.formula || cell.result === undefined || cell.result === null) {
    throw new Error(`Risultato mancante per ${field} (${sheet.name}!${address}).`);
  }
  return cell.result;
}

function readNumber(sheet: ExcelJS.Worksheet, address: string, field: string): number {
  const value = readResult(sheet, address, field);
  if (value === "") throw new Error(`Risultato mancante per ${field} (${sheet.name}!${address}).`);
  if (typeof value !== "number" || !Number.isFinite(value) || (field === "passaggi" && !Number.isInteger(value))) {
    throw new Error(`Risultato numerico non valido per ${field} (${sheet.name}!${address}).`);
  }
  return value;
}

export async function calculateQuote(input: CalculateQuoteInput): Promise<CalculateQuoteOutput> {
  const active = await loadActiveConfig();
  const sheets = requireSheets(active);
  const templatePath = resolveWorkbookPath(active);
  if (!(await stat(templatePath, { throwIfNoEntry: false }))?.isFile()) {
    throw new Error("Template workbook non trovato: " + templatePath);
  }

  const sessionDir = join(tmpdir(), "quotem4tic-" + randomUUID());
  const sessionPath = join(sessionDir, "workbook.xlsx");
  try {
    await mkdir(sessionDir, { recursive: true });
    await copyFile(templatePath, sessionPath);
    return await calculateSession(input, sessionPath, active, sheets);
  } finally {
    try {
      await rm(sessionDir, { recursive: true, force: true });
    } catch {
      // Cleanup is best effort so it cannot mask the calculation result.
    }
  }
}

async function calculateSession(input: CalculateQuoteInput, sessionPath: string, active: ActiveConfig, sheets: ActiveConfig["sheets"]): Promise<CalculateQuoteOutput> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(sessionPath);
  let request: CalculateQuoteInput;
  try {
    request = CalculateQuoteInput.parse(input);
  } catch (error) {
    if (!(error instanceof ZodError)) throw error;
    return {
      ok: false,
      errors: error.issues.map(({ path, message }) =>
        `DATO MANCANTE O NON VALIDO: ${path.join(".") || "input"} (${message})`,
      ),
      listinoVersion: readListinoVersion(workbook, sheets),
    };
  }

  const schema = await loadExtractionSchema(active);
  const serviceConfig = getServiceConfig(schema, request.service);
  if (!serviceConfig) {
    throw new Error(`Servizio "${request.service}" non trovato nello schema di estrazione.`);
  }

  const { version: listinoVersion } = checkAndUpdateVersion(workbook);
  const richieste = worksheet(workbook, sheets.request);
  richieste.getCell("A2").value = serviceConfig.label;
  richieste.getCell("B2").value = request.mq;
  const rule = serviceConfig.visitsPerWeekRule;
  const visitsPerWeek: number | undefined = request.visitsPerWeek;
  if (rule === "notApplicable") {
    if (visitsPerWeek !== undefined) {
      throw new Error(`visitsPerWeek non applicabile per il servizio "${request.service}".`);
    }
    // Calcolo!C3 supplies the single intervention without a visits input.
  } else {
    if (visitsPerWeek === undefined) {
      throw new Error(`visitsPerWeek obbligatorio per il servizio "${request.service}".`);
    }
    richieste.getCell("C2").value = visitsPerWeek;
  }
  richieste.getCell("D2").value = request.requestedDays?.join(", ") || null;
  richieste.getCell("E2").value = request.extraDiscount ?? 0;
  // Excel può salvare risultati in cache prima che la sessione abbia i suoi input.
  for (const sheet of [worksheet(workbook, sheets.calcolo), worksheet(workbook, sheets.preventivo)]) {
    sheet.eachRow((row) => row.eachCell((cell) => {
      const value = cell.value;
      if (value && typeof value === "object" && ("formula" in value || "sharedFormula" in value)) {
        cell.value = { ...value, result: undefined };
      }
    }));
  }
  await workbook.xlsx.writeFile(sessionPath);

  await recalcWorkbook(sessionPath);
  const recalculated = new ExcelJS.Workbook();
  await recalculated.xlsx.readFile(sessionPath);
  const recalculatedVersion = checkAndUpdateVersion(recalculated);
  if (recalculatedVersion.changed || recalculatedVersion.version !== listinoVersion) {
    throw new Error("La versione del listino è cambiata durante il ricalcolo.");
  }
  const calcolo = worksheet(recalculated, sheets.calcolo);
  const status = readResult(calcolo, "F1", "errore");
  if (typeof status !== "string") throw new Error("Valore non valido per errore (Calcolo!F1).");
  if (status.trim() && status !== "OK") {
    return { ok: false, errors: [status], listinoVersion };
  }

  const disponibilitaCell = active.outputCells.disponibilita;
  if (!disponibilitaCell) {
    throw new Error("config/active.json manca outputCells.disponibilita.");
  }
  const planning = readResult(calcolo, disponibilitaCell.cell, "disponibilita");
  const availability = CalculateQuoteOutput.shape.disponibilita.unwrap().safeParse(
    planning === "NON SPECIFICATO" ? "NON_SPECIFICATO" : planning,
  );
  if (!availability.success) throw new Error(`Valore non valido per disponibilita (${calcolo.name}!${disponibilitaCell.cell}).`);
  return {
    ok: true,
    errors: [],
    prezzoIntervento: readNumber(calcolo, "C2", "prezzoIntervento"),
    passaggi: readNumber(calcolo, "C3", "passaggi"),
    imponibilePrimaSconto: readNumber(calcolo, "C4", "imponibilePrimaSconto"),
    visitsPerWeek,
    scontoTier: readNumber(calcolo, "C5", "scontoTier"),
    imponibileTier: readNumber(calcolo, "C6", "imponibileTier"),
    scontoExtra: readNumber(calcolo, "C7", "scontoExtra"),
    imponibile: readNumber(calcolo, "C8", "imponibile"),
    iva: readNumber(calcolo, "C9", "iva"),
    totale: readNumber(calcolo, "C10", "totale"),
    disponibilita: availability.data,
    listinoVersion,
  };
}
