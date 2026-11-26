import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { checkAndUpdateVersion, prepareListinoVersioning } from '../../../packages/core/src/lib/listino-versioning.ts';

const outputDirectory = new URL('./', import.meta.url);
const outputFile = new URL('workbook.xlsx', outputDirectory);

function formatAvailability(sheet) {
  if (sheet.model.conditionalFormattings?.some(({ ref }) => ref === 'C2:G4')) return;
  sheet.addConditionalFormatting({
    ref: 'C2:G4',
    rules: [
      [1, 'FFDCFCE7', 'FF166534'],
      [0, 'FFE9EDF0', 'FF46535E'],
    ].map(([value, background, foreground]) => ({
      type: 'expression',
      formulae: [`AND(ISNUMBER(C2),C2=${value})`],
      style: {
        fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: background } },
        font: { color: { argb: foreground } },
      },
    })),
  });
}

const workbook = new ExcelJS.Workbook();
workbook.calcProperties.fullCalcOnLoad = true;
const euro = '#,##0.00 "€"';
const a4PaperSize = 9; // OOXML paper size code for A4.
const fineLavori = 'Pulizia di fine lavori';
const services = [
  ['Uffici e negozi', 1.8, 60, 'Sconti configurabili nella tabella Visite/settimana.'],
  [fineLavori, 3.5, 60, 'Un solo passaggio. Nessuno sconto frequenza.'],
];
const planningDays = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven'];
const navy = 'FF233B53';
const border = { style: 'thin', color: { argb: 'FFD5DFE8' } };

function fill(argb) {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

function addSheet(name, widths) {
  const sheet = workbook.addWorksheet(name, { views: [{ showGridLines: false }] });
  sheet.columns = widths.map((width) => ({
    width,
    style: { font: { name: 'Arial', size: 10 }, alignment: { vertical: 'middle' } },
  }));
  sheet.properties.defaultRowHeight = 19;
  return sheet;
}

function addHeader(sheet, rowNumber, labels) {
  const row = sheet.getRow(rowNumber);
  row.values = labels;
  row.height = 27;
  row.eachCell((cell) => {
    cell.fill = fill(navy);
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
}

function markInput(cell) {
  cell.fill = fill('FFFFF2CC');
  cell.protection = { locked: false };
  cell.border = { bottom: border };
}

function reserveResult(cell, numFmt = 'General') {
  cell.protection = { locked: true };
  cell.numFmt = numFmt;
  cell.border = { bottom: border };
}

function addDropdown(cell, options) {
  cell.dataValidation = {
    type: 'list',
    allowBlank: true,
    formulae: [`"${options.join(',')}"`],
    showErrorMessage: true,
    errorStyle: 'stop',
    errorTitle: 'Valore non valido',
    error: 'Seleziona un valore dal menu a tendina.',
  };
}

const listino = addSheet('Listino', [45, 17, 15, 76]);
addHeader(listino, 1, ['Servizio', 'Tariffa €/mq', 'Minimo €', 'Note']);
listino.addRows(services);
for (const row of [2, 3]) {
  listino.getCell(`B${row}`).numFmt = '0.00';
  listino.getCell(`C${row}`).numFmt = '0';
  listino.getCell(`D${row}`).alignment = { vertical: 'middle', wrapText: true };
  listino.getRow(row).height = 30;
}
listino.getRow(7).values = ['IVA', 0.22];
listino.getRow(8).values = ['Listino versione', '1.0'];
listino.getRow(9).values = ['Data', new Date('2026-11-09T00:00:00Z')];
listino.getCell('B7').numFmt = '0%';
listino.getCell('B9').numFmt = 'yyyy-mm-dd';
addHeader(listino, 10, ['Visite/settimana', 'Sconto %']);
listino.addRows([[1, 0], [2, 5], [3, 5], [4, 5], [5, 10]]);

const disponibilita = addSheet('Disponibilita', [19, 15, 8, 8, 8, 8, 8]);
addHeader(disponibilita, 1, ['Settimana', 'Squadra', ...planningDays]);
disponibilita.addRows([
  ['2026-W46', 'A', 1, 1, 1, 1, 1],
  ['2026-W46', 'B', 1, 1, 1, 0, 1],
  ['2026-W46', 'C', 0, 1, 0, 1, 1],
]);
disponibilita.getCell('A6').value = '1 = disponibile, 0 = non disponibile';
formatAvailability(disponibilita);

const richiesta = addSheet('Richiesta', [29, 19, 24, 30, 21, 44]);
addHeader(richiesta, 1, ['Servizio', 'Superficie (mq)', 'Visite/settimana', 'Giorni richiesti', 'Sconto extra (%)', 'Note']);
richiesta.getRow(2).height = 24;
for (const address of ['A2', 'B2', 'C2', 'D2', 'E2', 'F2']) {
  markInput(richiesta.getCell(address));
}
richiesta.getCell('D2').numFmt = '@';
addDropdown(richiesta.getCell('A2'), services.map(([name]) => name));
for (const [address, min, max] of [['C2', 1, 5], ['E2', 0, 50]]) {
  richiesta.getCell(address).dataValidation = {
    type: 'whole', operator: 'between', allowBlank: true, formulae: [min, max],
    showErrorMessage: true, errorStyle: 'stop', errorTitle: 'Valore non valido',
    error: 'Inserisci un intero nell’intervallo indicato.',
  };
}
richiesta.getCell('E2').value = 0;

const calcolo = addSheet('Calcolo', [35, 40, 23, 3, 11, 48]);
addHeader(calcolo, 1, ['Passo', 'Formula', 'Risultato']);
calcolo.addRows([
  ['Prezzo per intervento', 'max(mq × tariffa, minimo)'],
  ['Passaggi mensili', 'Visite a settimana × 4 (fine lavori: 1)'],
  ['Imponibile prima sconto', 'prezzo × passaggi'],
  ['Sconto tier (%)', 'Da Listino!A11:B15'],
  ['Imponibile dopo sconto tier', 'Prima degli sconti × (1 − tier / 100)'],
  ['Sconto extra (%)', 'Da Richiesta!E2'],
  ['Imponibile netto', 'Dopo sconto tier × (1 − extra / 100)'],
  ['IVA', 'imponibile × aliquota di listino'],
  ['Totale', 'imponibile + IVA'],
]);
calcolo.getCell('A12').value = 'Stato disponibilità';
const availabilityAddress = 'C12';
const availability = calcolo.getCell(availabilityAddress);
reserveResult(availability);
availability.font = { ...availability.font, bold: true };

const requestedDays = 'TRIM(Richiesta!D2)';
const dayList = `SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(${requestedDays},CHAR(10),","),";",",")," ",",")`;
const isRequested = (day) => `ISNUMBER(SEARCH(",${day.toLowerCase()}",","&${dayList}))`;
const requested = planningDays.map(isRequested);
const covered = planningDays.map((day, index) => {
  const column = String.fromCharCode('C'.charCodeAt(0) + index);
  return `--AND(${isRequested(day)},SUM(Disponibilita!${column}2:${column}4)>0)`;
});
const requestedCount = `SUM(${requested.map((test) => `--${test}`).join(',')})`;
const coveredCount = `SUM(${covered.join(',')})`;
const available = 'DISPONIBILE';
availability.value = {
  formula: `IF(${requestedDays}="","NON SPECIFICATO",IF(${coveredCount}=0,"ASSENTE",IF(${coveredCount}=${requestedCount},"${available}","PARZIALE")))`,
};
calcolo.addConditionalFormatting({
  ref: availabilityAddress,
  rules: [
    [available, 'FFDCFCE7', 'FF166534'],
    ['PARZIALE', 'FFFEF3C7', 'FF854D0E'],
    ['ASSENTE', 'FFFEE2E2', 'FFB91C1C'],
  ].map(([label, background, foreground]) => ({
    type: 'expression',
    formulae: [`${availabilityAddress}="${label}"`],
    style: {
      fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: background } },
      font: { color: { argb: foreground } },
    },
  })),
});

const service = 'Richiesta!A2';
const area = 'Richiesta!B2';
const visits = 'Richiesta!C2';
const extra = 'Richiesta!E2';
const isFineLavori = `${service}="${fineLavori}"`;
const tariffTable = 'Listino!$A$2:$C$3';
const statusAddress = '$F$1';
const missing = 'DATO MANCANTE';
const status = calcolo.getCell('F1');
const statusLabel = calcolo.getCell('E1');
statusLabel.value = 'Errore';
statusLabel.font = { ...statusLabel.font, bold: true };
reserveResult(status);
status.font = { ...status.font, bold: true };
status.value = {
  formula: `IF(OR(${service}="",${area}=""),"${missing}",IF(AND(NOT(${isFineLavori}),${visits}=""),"${missing}: visite/settimana","OK"))`,
};
calcolo.addConditionalFormatting({
  ref: 'F1',
  rules: [
    { type: 'expression', formulae: [`LEFT(${statusAddress},LEN("${missing}"))="${missing}"`], style: { font: { color: { argb: 'FFB91C1C' } } } },
    { type: 'expression', formulae: [`${statusAddress}="OK"`], style: { font: { color: { argb: 'FF166534' } } } },
  ],
});

const calculations = [
  ['C2', euro, `MAX(${area}*VLOOKUP(${service},${tariffTable},2,FALSE),VLOOKUP(${service},${tariffTable},3,FALSE))`],
  ['C3', '0', `IF(${isFineLavori},1,${visits}*4)`],
  ['C4', euro, 'C2*C3'],
  ['C5', '0.##', `IF(${isFineLavori},0,IFERROR(VLOOKUP(${visits},Listino!$A$11:$B$15,2,FALSE),0))`],
  ['C6', euro, 'C4-(C4*C5/100)'],
  ['C7', '0.##', `IF(${extra}="",0,${extra})`],
  ['C8', euro, 'C6-(C6*C7/100)'],
  ['C9', euro, 'C8*Listino!$B$7'],
  ['C10', euro, 'C8+C9'],
];
for (const [address, format, formula] of calculations) {
  const cell = calcolo.getCell(address);
  reserveResult(cell, format);
  cell.value = { formula: `IF(${statusAddress}="OK",${formula},"")` };
}

const preventivo = addSheet('Preventivo', [26, 12, 24, 16, 10, 15, 13, 15]);
preventivo.pageSetup = {
  ...preventivo.pageSetup,
  paperSize: a4PaperSize,
  orientation: 'landscape',
  fitToPage: true,
  fitToWidth: 1,
  fitToHeight: 1,
  // ExcelJS 4.4 aggiunge il $ della colonna, mentre Calc richiede anche quello della riga.
  printArea: 'A$1:H$16',
};
preventivo.getCell('A1').value = 'Nitida Servizi srl';
preventivo.getCell('A1').font = { name: 'Arial', size: 16, bold: true, color: { argb: navy } };
preventivo.getRow(1).height = 30;
preventivo.mergeCells('B2:C2');
preventivo.getCell('A2').value = 'Preventivo per:';
preventivo.getCell('B2').value = '[cliente]';
preventivo.getCell('A3').value = 'Data:';
preventivo.getCell('B3').value = '[data]';
preventivo.getCell('B3').numFmt = 'yyyy-mm-dd';
preventivo.getCell('A4').value = 'Listino versione:';
markInput(preventivo.getCell('B2'));
markInput(preventivo.getCell('B3'));
reserveResult(preventivo.getCell('B4'));

addHeader(preventivo, 6, [
  'Servizio', 'Superficie', 'Visite/settimana', 'Prezzo intervento', 'Passaggi',
]);
for (const address of ['A7', 'B7', 'C7']) {
  reserveResult(preventivo.getCell(address));
}
reserveResult(preventivo.getCell('E7'), '0');
for (const address of ['D7', 'H12', 'H13', 'H14']) {
  reserveResult(preventivo.getCell(address), euro);
}
preventivo.getRow(14).height = 26;
preventivo.getCell('G14').value = 'Totale';
for (const address of ['G14', 'H14']) {
  const cell = preventivo.getCell(address);
  cell.fill = fill(navy);
  cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
}

const quoteFields = {
  B4: 'Listino!$F$1',
  A7: `IF(${isFineLavori},"Intervento singolo",${service})`,
  B7: area,
  C7: `IF(${isFineLavori},"",${visits})`,
  D7: 'Calcolo!C2',
  E7: 'Calcolo!C3',
  H12: 'Calcolo!C8',
  H13: 'Calcolo!C9',
  H14: 'Calcolo!C10',
  A9: 'IF(OR(Calcolo!C5>0,Calcolo!C7>0),"Imponibile prima degli sconti","")',
  H9: 'IF(A9="","",Calcolo!C4)',
  A10: 'IF(Calcolo!C5>0,"Sconto visite settimanali ("&Calcolo!C5&"%)","")',
  H10: 'IF(A10="","",Calcolo!C6-Calcolo!C4)',
  A11: 'IF(Calcolo!C7>0,"Sconto extra ("&Calcolo!C7&"%)","")',
  H11: 'IF(A11="","",Calcolo!C8-Calcolo!C6)',
};
for (const [address, formula] of Object.entries(quoteFields)) {
  preventivo.getCell(address).value = { formula: `IF(Calcolo!${statusAddress}="OK",${formula},"")` };
}

preventivo.getCell('G12').value = 'Imponibile netto';
preventivo.getCell('G13').value = 'IVA (22%)';
for (const row of [9, 10, 11]) {
  preventivo.mergeCells(`A${row}:G${row}`);
  reserveResult(preventivo.getCell(`H${row}`), euro);
}
preventivo.mergeCells('A16:H16');
preventivo.getRow(16).height = 24;
const warning = preventivo.getCell('A16');
warning.protection = { locked: true };
warning.font = { ...warning.font, bold: true, color: { argb: 'FFB91C1C' } };
warning.value = {
  formula: `IF(Calcolo!${availabilityAddress}="${available}","","ATTENZIONE: Verificare disponibilità squadre per i giorni richiesti")`,
};

for (const sheet of [richiesta, calcolo, preventivo]) {
  await sheet.protect('');
}

prepareListinoVersioning(workbook);
const original = await readFile(outputFile).catch((error) => {
  if (error.code !== 'ENOENT') throw error;
  return null;
});
if (original) {
  const previous = new ExcelJS.Workbook();
  await previous.xlsx.load(original);
  for (const [name, addresses] of [
    ['Listino', ['A2', 'B2', 'C2', 'A3', 'B3', 'C3', 'B7', 'B8', 'B9', 'F1', 'F2', 'F3', 'G1']],
    ['Disponibilita', Array.from({ length: 3 }, (_, row) =>
      Array.from('ABCDEFG', (column) => column + (row + 2))).flat()],
    ['Richiesta', ['A2', 'B2', 'D2']],
    ['Preventivo', ['B2', 'B3']],
  ]) {
    const source = previous.getWorksheet(name);
    const target = workbook.getWorksheet(name);
    if (!source) continue;
    for (const address of addresses) target.getCell(address).value = source.getCell(address).value;
  }
  const oldListino = previous.getWorksheet('Listino');
  const oldRequest = previous.getWorksheet('Richiesta');
  if (oldListino?.getCell('A10').value === 'Visite/settimana') {
    for (let row = 11; row <= 15; row++) listino.getCell(row, 2).value = oldListino.getCell(row, 2).value;
    if (oldRequest) {
      for (const address of ['C2', 'E2', 'F2']) richiesta.getCell(address).value = oldRequest.getCell(address).value;
    }
  } else if (oldRequest) {
    const previousVisits = new Map([['1 volta/settimana', 1], ['2 volte/settimana', 2], ['Tutti i giorni (lun-ven)', 5]]);
    richiesta.getCell('C2').value = previousVisits.get(oldRequest.getCell('C2').value) ?? null;
    richiesta.getCell('F2').value = oldRequest.getCell('E2').value;
    for (const [row, address] of [[12, 'B5'], [15, 'B6']]) {
      const discount = oldListino?.getCell(address).value;
      if (typeof discount === 'number') listino.getCell(row, 2).value = discount * 100;
    }
  }
  previous.getWorksheet('Modifiche')?.eachRow((row, index) => {
    if (index > 1) workbook.getWorksheet('Modifiche').addRow(row.values);
  });
}
checkAndUpdateVersion(workbook);
await mkdir(outputDirectory, { recursive: true });
const temporary = new URL(`.${randomUUID()}.xlsx`, outputDirectory);
try {
  await workbook.xlsx.writeFile(fileURLToPath(temporary));
  if (original && !(await readFile(outputFile)).equals(original)) {
    throw new Error('Il workbook è cambiato durante l’aggiornamento.');
  }
  await rename(temporary, outputFile);
} finally {
  await rm(temporary, { force: true });
}
