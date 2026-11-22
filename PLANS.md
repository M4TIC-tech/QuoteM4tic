# Preventivo Nitida — Roadmap

## Principio guida
Ogni tranche termina con un prodotto demoabile. Se il tempo si esaurisce alla fine
di qualsiasi tranche, il sistema racconta comunque la lezione del bando. Le tranche
sono cumulative: nulla viene buttato via.

---

## Tranche 1 — Demo minima funzionante
**Obiettivo**: dimostrare che il metodo funziona. Anna usa Claude Desktop.

### Fase 0 — Setup
- Scope bloccato: la demo mostra il preventivo. Planning blocca. WhatsApp/estratto conto
  sono slide finali, non demo.
- 5 casi di test documentati con output atteso (vedi `GOALS.md`).
- LibreOffice installato.
- Decisione: il server MCP espone solo `calculate_quote` e `render_quote`.
  L'estrazione la fa l'LLM via Structured Output.

**Checkpoint**: documento con i 5 casi di test approvato.

### Fase 1 — Excel
- **1.1** Scaffold `nitida.xlsx` con 5 fogli (`Listino`, `Disponibilita`,
  `Richiesta`, `Calcolo`, `Preventivo`). Intestazioni, dati statici, celle di input
  evidenziate, dropdown.
- **1.2** Formule di calcolo con null-handling: `max(mq × tariffa, 60)`, sconto
  frequenza, IVA 22%, controllo `DATO MANCANTE`.
- **1.3** Validazione planning: formula che restituisce `DISPONIBILE` /
  `PARZIALE` / `ASSENTE` leggendo `Disponibilita`.
- **1.4** Formattazione e protezione celle.

**Checkpoint**: i 5 casi di test tornano al centesimo in Excel. Un campo vuoto
produce "DATO MANCANTE", non zero.

### Fase 2 — MCP server
- **2.1** Scaffold monorepo (TypeScript, Zod, tsup, pnpm). Struttura uguale a
  `token-efficient-mcp`.
- **2.2** Schema Zod per `calculate_quote` (input: servizio, mq, frequenza,
  giorni) e output (prezzo, imponibile, iva, totale, disponibilita,
  listino_version, errors).
- **2.3** Tool `calculate_quote`: copia template in `archivio/sessions/{id}.xlsx`,
  scrive celle, lancia LibreOffice headless, rilegge valori, restituisce JSON.
- **2.4** Tool `render_quote`: HTML → PDF → `archivio/`, restituisce percorso.

**Checkpoint**: MCP Inspector chiama i tool con input noti → output corretto.
Claude Desktop (config locale) chiama `calculate_quote` → totale corretto.

### Fase 3 — Estrazione
- **3.1** System prompt (campi, categorie, null per mancanti, segnalazione
  ambiguità, difesa prompt injection).
- **3.2** Structured Output con schema JSON derivato da Zod.
- **3.3** (Opzionale) `update_field` per correzioni mirate in chat.

**Checkpoint**: accuratezza ≥90% sui 5 casi di test. Se <90%, riscrivere il
prompt prima di chiudere la tranche.

---

## Tranche 2 — Demo presentabile
**Obiettivo**: Anna ha un'interfaccia dedicata.

### Fase 4 — Backend
- **4.1** Express su `127.0.0.1` con `/api/extract`, `/api/calculate`, `/api/render`.
- **4.2** `config.json` con percorsi a `listino.xlsx`, `template.xlsx`, `archivio/`.
  Prima esecuzione: guida alla scelta dei percorsi.
- **4.3** API key in `.env`, mai nel frontend.

**Checkpoint**: i tre endpoint funzionano con `curl`, indipendenti dal frontend.

### Fase 5 — Web app
- **5.1** Layout a tre sezioni (incolla → conferma → risultato).
- **5.2** Gestione stati: loading, campo mancante, nessuna squadra disponibile.
- **5.3** Stile semplice, bottoni grandi, italiano naturale.

**Checkpoint**: click-through sui 5 casi. Correzione campo funziona. PDF scaricabile.

---

## Tranche 3 — Demo solida
**Obiettivo**: tutto regge sotto pressione.

### Fase 6 — Test E2E e scenari
- **6.1** I 5 casi base end-to-end.
- **6.2** Scenario planning: cliente chiede lun–ven, giovedì scoperto → sistema blocca.
- **6.3** Scenario listino: cambia tariffa, rigenera → totale cambia; PDF vecchio
  mantiene vecchia versione.
- **6.4** Scenario dati mancanti: appartamento fine lavori senza frequenza.

**Checkpoint**: tutti e tre gli scenari funzionano, nessuna regressione sui 5 casi.

### Fase 7 — Rehearsal
- **7.1** Script cronometrato (2 min problema, 3 min metodo, 7 min demo,
  2 min scenari, 1 min evoluzione).
- **7.2** Due run complete con pubblico.
- **7.3** Piano B: screen recording.

**Checkpoint**: due run da 15 minuti senza sforare, con domande gestite.

---

## Regola operativa
**Non si passa alla tranche successiva finché il checkpoint di quella precedente
non è verde.** Non si "abbozza la web app" durante la Fase 3. Una tranche per volta.

---

## Dove si concentra il rischio
- **Fase 2** (LibreOffice headless): punto tecnicamente più delicato.
- **Fase 3** (accuratezza estrazione): unica parte non deterministica.
- **Fase 5** (UX web app): se Anna non capisce dove cliccare, il prodotto non serve.
- **Fase 6** (scenari): scoprono bug che i 5 casi base non rivelano.