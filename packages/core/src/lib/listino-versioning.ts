import { createHash } from "node:crypto";
import type { Workbook, Worksheet } from "exceljs";

type Tariff = [service: string, rate: number];

function getListino(workbook: Workbook): Worksheet {
  const sheet = workbook.getWorksheet("Listino");
  if (!sheet) throw new Error("Foglio Listino mancante.");
  return sheet;
}

function readTariffs(sheet: Worksheet): Tariff[] {
  const tariffs: Tariff[] = [2, 3].map((row) => {
    const name = sheet.getCell(`A${row}`).value;
    const rate = sheet.getCell(`B${row}`).value;
    if (typeof name !== "string" || !name.trim() || typeof rate !== "number" || !Number.isFinite(rate)) {
      throw new Error(`Tariffa non valida in Listino!A${row}:B${row}.`);
    }
    return [name, rate];
  });
  if (sheet.getCell("A10").value === "Visite/settimana") {
    for (let row = 11; row <= 15; row++) {
      const visits = sheet.getCell(`A${row}`).value;
      const discount = sheet.getCell(`B${row}`).value;
      if (visits !== row - 10 || typeof discount !== "number" || !Number.isFinite(discount) || discount < 0 || discount > 100) {
        throw new Error(`Sconto non valido in Listino!A${row}:B${row}.`);
      }
      tariffs.push([`Sconto per ${visits} visite/settimana`, discount]);
    }
  }
  return tariffs;
}

function hash(snapshot: string): string {
  return createHash("sha256").update(snapshot, "utf8").digest("hex");
}

export function computeListinoHash(workbook: Workbook): string {
  return hash(JSON.stringify(readTariffs(getListino(workbook))));
}

export function prepareListinoVersioning(workbook: Workbook): void {
  const sheet = getListino(workbook);
  sheet.getCell("E1").value = "Listino versione";
  sheet.getCell("E2").value = "Hash tariffe";
  sheet.getCell("E3").value = "Ultimo aggiornamento";
  sheet.getCell("F1").value ??= "1.0";
  sheet.getColumn("E").width = 24;
  sheet.getColumn("F").width = 68;
  sheet.getColumn("G").hidden = true;
  sheet.getCell("F3").numFmt = "dd/mm/yyyy hh:mm:ss";
  if (!workbook.getWorksheet("Modifiche")) {
    const changes = workbook.addWorksheet("Modifiche", { views: [{ state: "frozen", ySplit: 1 }] });
    changes.columns = [
      { header: "Data/Ora", width: 23, style: { numFmt: "dd/mm/yyyy hh:mm:ss" } },
      { header: "Versione precedente", width: 24 },
      { header: "Versione nuova", width: 20 },
      { header: "Tariffa modificata", width: 48 },
      { header: "Valore vecchio", width: 18, style: { numFmt: "0.00" } },
      { header: "Valore nuovo", width: 18, style: { numFmt: "0.00" } },
    ];
    changes.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    changes.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF233B53" } };
  }
}

export function checkAndUpdateVersion(workbook: Workbook): { version: string; changed: boolean; diff: string | null } {
  const sheet = getListino(workbook);
  const tariffs = readTariffs(sheet);
  const snapshot = JSON.stringify(tariffs);
  const currentHash = hash(snapshot);
  const savedHash = sheet.getCell("F2").value;
  if (!savedHash) {
    prepareListinoVersioning(workbook);
    sheet.getCell("F1").value = "1.0";
    sheet.getCell("B8").value = "1.0";
    sheet.getCell("F2").value = currentHash;
    sheet.getCell("G1").value = snapshot;
    return { version: "1.0", changed: false, diff: null };
  }

  const previous = sheet.getCell("F1").value;
  const versionParts = typeof previous === "string" ? /^(\d+)\.(\d+)$/.exec(previous) : null;
  if (!versionParts || typeof previous !== "string") throw new Error("Versione non valida in Listino!F1.");
  if (savedHash === currentHash) return { version: previous, changed: false, diff: null };

  // G1 conserva i valori precedenti: il solo hash non permette di ricostruirli.
  const savedSnapshot = sheet.getCell("G1").value;
  if (typeof savedSnapshot !== "string" || hash(savedSnapshot) !== savedHash) {
    throw new Error("Storico delle tariffe non valido in Listino!G1.");
  }
  const previousTariffs = JSON.parse(savedSnapshot) as Tariff[];
  const version = `${versionParts[1]}.${BigInt(versionParts[2]) + 1n}`;
  const updatedAt = new Date();
  prepareListinoVersioning(workbook);
  const changes = workbook.getWorksheet("Modifiche")!;
  const euros = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const diff = tariffs.flatMap(([service, rate], index) => {
    const [oldService, oldRate] = previousTariffs[index] ?? [service, null];
    if (oldService === service && oldRate === rate) return [];
    const label = oldService === service ? service : `${oldService} → ${service}`;
    changes.addRow([updatedAt, previous, version, label, oldRate, rate]);
    return [`${label}: ${(oldRate === null ? "—" : euros.format(oldRate))} → ${euros.format(rate)}`];
  });
  sheet.getCell("F1").value = version;
  sheet.getCell("B8").value = version;
  sheet.getCell("F2").value = currentHash;
  sheet.getCell("F3").value = updatedAt;
  sheet.getCell("G1").value = snapshot;
  return { version, changed: true, diff: diff.join("\n") };
}
