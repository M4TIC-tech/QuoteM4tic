import { randomUUID } from "node:crypto";
import { access, mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { CalculateQuoteInput, CalculateQuoteOutput } from "@preventivo-nitida/core";
import { checkAndUpdateVersion } from "@preventivo-nitida/core/listino-versioning";
import ExcelJS from "exceljs";
import { ZodError } from "zod";
import { recalcWorkbook } from "./libreoffice.js";
import { getArchivioPath, getWorkbookPath } from "./paths.js";

// Il contratto MCP usa codici stabili, mentre le formule Excel leggono le
// etichette esatte del menu a tendina in Richiesta!A2.
const serviceLabels = {
  uffici: "Uffici e negozi",
  fine_lavori: "Pulizia di fine lavori",
} satisfies Record<CalculateQuoteInput["service"], string>;


function worksheet(workbook: ExcelJS.Workbook, name: string): ExcelJS.Worksheet {
  const sheet = workbook.getWorksheet(name);
  if (!sheet) throw new Error(`Foglio ${name} mancante nel workbook Nitida.`);
  return sheet;
}

function readListinoVersion(workbook: ExcelJS.Workbook): string {
  const sheet = worksheet(workbook, "Listino");
  const value = sheet.getCell("F1").value ?? sheet.getCell("B8").value;
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("listinoVersion mancante o non valida nel foglio Listino.");
  }
  return value;
}

async function readVersionedTemplate(template: string): Promise<ExcelJS.Workbook> {
  const lockPath = `${template}.version.lock`;
  const lock = await open(lockPath, "wx").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") throw new Error("Il listino è in aggiornamento. Riprova tra poco.");
    throw error;
  });
  const temporary = join(dirname(template), `.${randomUUID()}.xlsx`);
  try {
    const original = await readFile(template);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Uint8Array.from(original).buffer);
    const needsBaseline = !worksheet(workbook, "Listino").getCell("F2").value;
    const update = checkAndUpdateVersion(workbook);
    if (needsBaseline || update.changed) {
      const filename = basename(template);
      const editorLocks = [`~$${filename}`, `.~lock.${filename}#`];
      for (const editorLock of editorLocks) {
        const editing = await access(join(dirname(template), editorLock)).then(() => true, (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return false;
          throw error;
        });
        if (editing) throw new Error("Salva e chiudi il file Excel prima di aggiornare il listino.");
      }
      await writeFile(temporary, Buffer.from(await workbook.xlsx.writeBuffer()), { flag: "wx" });
      if (!(await readFile(template)).equals(original)) {
        throw new Error("Il file Excel è cambiato durante l'aggiornamento. Riprova.");
      }
      await rename(temporary, template);
    }
    return workbook;
  } finally {
    try {
      await rm(temporary, { force: true });
    } finally {
      await lock.close();
      await rm(lockPath);
    }
  }
}

async function readTemplateListinoVersion(): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(getWorkbookPath());
  return readListinoVersion(workbook);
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
      listinoVersion: await readTemplateListinoVersion(),
    };
  }

  if (request.service === "uffici" && request.visitsPerWeek === undefined) {
    return {
      ok: false,
      errors: ["DATO MANCANTE: visite/settimana (obbligatorio per uffici e negozi)"],
      listinoVersion: await readTemplateListinoVersion(),
    };
  }

  const template = getWorkbookPath();
  const sessions = join(getArchivioPath(), "sessions");
  await mkdir(sessions, { recursive: true });
  const session = join(sessions, `${randomUUID()}.xlsx`);
  const workbook = await readVersionedTemplate(template);
  const { version: listinoVersion } = checkAndUpdateVersion(workbook);
  const richieste = worksheet(workbook, "Richiesta");
  richieste.getCell("A2").value = serviceLabels[request.service];
  richieste.getCell("B2").value = request.mq;
  // La formula Excel applica un solo passaggio per fine_lavori, qualunque sia C2.
  const visitsPerWeek = request.service === "uffici" ? request.visitsPerWeek : undefined;
  richieste.getCell("C2").value = visitsPerWeek ?? 1;
  richieste.getCell("D2").value = request.requestedDays?.join(", ") || null;
  richieste.getCell("E2").value = request.extraDiscount ?? 0;
  // Excel può salvare risultati in cache prima che la sessione abbia i suoi input.
  for (const sheet of [worksheet(workbook, "Calcolo"), worksheet(workbook, "Preventivo")]) {
    sheet.eachRow((row) => row.eachCell((cell) => {
      const value = cell.value;
      if (value && typeof value === "object" && ("formula" in value || "sharedFormula" in value)) {
        cell.value = { ...value, result: undefined };
      }
    }));
  }
  await workbook.xlsx.writeFile(session);

  await recalcWorkbook(session);
  const recalculated = new ExcelJS.Workbook();
  await recalculated.xlsx.readFile(session);
  const recalculatedVersion = checkAndUpdateVersion(recalculated);
  if (recalculatedVersion.changed || recalculatedVersion.version !== listinoVersion) {
    throw new Error("La versione del listino è cambiata durante il ricalcolo.");
  }
  const calcolo = worksheet(recalculated, "Calcolo");
  const status = readResult(calcolo, "F1", "errore");
  if (typeof status !== "string") throw new Error("Valore non valido per errore (Calcolo!F1).");
  if (status.trim() && status !== "OK") {
    return { ok: false, errors: [status], listinoVersion };
  }

  const planning = readResult(calcolo, "C12", "disponibilita");
  const availability = CalculateQuoteOutput.shape.disponibilita.unwrap().safeParse(
    planning === "NON SPECIFICATO" ? "NON_SPECIFICATO" : planning,
  );
  if (!availability.success) throw new Error("Valore non valido per disponibilita (Calcolo!C12).");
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
