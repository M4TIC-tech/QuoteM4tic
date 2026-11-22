# Preventivo Nitida — Prompt riutilizzabili

Prompt pronti da incollare in Codex per i task ricorrenti. Ogni prompt
presuppone di essere eseguito dalla radice del repository, con Codex in modalità
Plan (`/plan` o `Shift+Tab`) per i task non banali.

---

## 1. Verifica i 5 casi di test (esegui dopo ogni modifica a Excel o MCP)

```
Context: see AGENTS.md and GOALS.md at the repo root.

Task: esegui i 5 casi di test definiti in GOALS.md tramite il foglio
`Richiesta` di `data/nitida.xlsx`. Per ciascuno:

1. Apri il foglio `Richiesta` e inserisci i valori del caso.
2. Leggi il totale dal foglio `Calcolo`.
3. Confrontalo con il valore atteso in GOALS.md.

Riporta una tabella con:
| Caso | Atteso | Ottenuto | Pass/Fail |

Se anche un solo caso fallisce, NON considerare il task chiuso. Descrivi
quale formula o cella produce il valore errato e proponi una correzione.

Non modificare nessun file. Solo verifica e riporta.
```

---

## 2. Test manuale del MCP server (dopo modifiche ai tool)

```
Context: see AGENTS.md at the repo root.

Task: verifica che i tool `calculate_quote` e `render_quote` funzionino
correttamente dopo le ultime modifiche.

1. Compila `pnpm build` dalla radice.
2. Apri MCP Inspector con:
   `npx @modelcontextprotocol/inspector node packages/mcp-server/dist/index.js`
3. Chiama `calculate_quote` con input del caso 2 (assicurazioni):
   servizio: "uffici", mq: 300, frequenza: "2x_week"
4. Verifica che il totale restituito sia 5006.88
5. Chiama `render_quote` con l'output di `calculate_quote`
6. Verifica che il PDF sia stato generato in `archivio/`

Riporta i passaggi con PASS/FAIL. Non modificare codice.
```

---

## 3. Aggiungi un nuovo foglio Excel (es. per scenari futuri)

```
Context: see AGENTS.md at the repo root.

Task: aggiungi un nuovo foglio `[nome]` a `data/nitida.xlsx`.

- Intestazione: [specifica colonne]
- Dati iniziali: [specifica righe]
- Formattazione: [specifica stile]
- Lo script `scripts/build-workbook.mjs` deve includere il nuovo foglio.
- Il nuovo foglio non deve rompere i fogli esistenti né le formule in `Calcolo`.

Done when: `pnpm build:workbook` genera il file, il nuovo foglio è visibile in
LibreOffice, e i 5 casi di test continuano a tornare al centesimo.

Non toccare i fogli esistenti.
```

---

## 4. Debug del calcolo LibreOffice headless (quando un valore è nullo)

```
Context: see AGENTS.md at the repo root.

Sintomo: il tool `calculate_quote` restituisce `null` o `0` per uno o più campi
del foglio `Calcolo` invece dei valori attesi.

Task: diagnostica il problema. Fai in ordine:

1. Apri `archivio/sessions/{ultimo-id}.xlsx` in LibreOffice manualmente.
2. Verifica che le 4 celle di input contengano i valori attesi.
3. Verifica che le celle del foglio `Calcolo` abbiano le formule corrette.
4. Verifica se LibreOffice ha ricalcolato (forza con Ctrl+Shift+F9) e se i
   valori cambiano.
5. Controlla il log di `soffice.exe` per errori.

Riporta:
- Lo stato delle celle di input
- Lo stato delle formule
- Se il ricalcolo manuale produce i valori attesi
- La diagnosi (es. "il file viene scritto ma non ricalcolato")

Non modificare codice finché non hai una diagnosi.
```

---

## 5. Aggiungi un nuovo servizio al listino

```
Context: see AGENTS.md at the repo root.

Task: aggiungi il servizio `[nome]` al foglio `Listino` di `data/nitida.xlsx`.

- Tariffa: [valore] €/mq
- Minimo: [valore] €
- Note: [eventuali sconti frequenza]
- Aggiungi il servizio al menu a tendina del foglio `Richiesta`.

Il servizio NON deve essere attivo per impostazione predefinita nel foglio
`Richiesta` fino a quando non viene selezionato.

Done when: il servizio appare nel dropdown, selezionandolo e inserendo i dati
il calcolo funziona, i 5 casi di test continuano a tornare al centesimo.
```

---

## 6. Verifica del prompt di estrazione (accuratezza LLM)

```
Context: see AGENTS.md at the repo root. Il prompt di estrazione è in
`packages/backend/prompts/extract.md`.

Task: verifica l'accuratezza dell'estrazione sui 5 casi di test.

Per ogni caso:
1. Apri una nuova sessione con l'API (Claude o OpenAI, come configurato)
2. Invia il messaggio del cliente (dal testo del caso)
3. Confronta i campi estratti con quelli attesi in GOALS.md

Riporta una tabella con:
| Caso | Campi corretti | Campi errati | Mancanti | Ambiguità segnalate |

Se l'accuratezza è <90%, proponi modifiche specifiche al prompt (non
riscriverlo interamente). Non modificare i file.
```

---

## 7. Commit standard (dopo ogni task completato)

```
Context: see AGENTS.md at the repo root.

Task: esegui il commit del task appena completato.

1. `git add -A`
2. `git commit -m "tipo(scope): descrizione breve"`
3. `git push`

Tipi ammessi: feat, fix, docs, test, chore.
Scope tipici: excel, mcp, backend, webapp, extraction, layout.

Riporta il messaggio di commit proposto e l'output di git.
```

---

## 8. Checklist di fine sessione (prima di chiudere Codex)

```
Context: see AGENTS.md at the repo root.

Task: esegui la checklist di fine sessione.

1. `pnpm -r exec tsc --noEmit` passa?
2. I 5 casi di test tornano al centesimo?
3. Nessun file non tracciato in `git status`?
4. Il lavoro fatto è committato e pushato?
5. Il prossimo task è identificato in PLANS.md?

Riporta PASS/FAIL per ogni punto. Se un punto è FAIL, non chiudere la sessione
finché non è risolto o documentato come lavoro in sospeso.
```

---

## Note sull'uso

- **Effort consigliato**: `high` per Fase 1, 2, 3; `medium` per Fase 4, 5;
  `high` per Fase 6; `medium` per Fase 7.
- **Plan mode**: usare `/plan` prima dei task 1.2, 1.3, 2.3, 2.4, 3.1, 3.2.
- **Test mode**: usare `/test` dopo ogni modifica a Excel o ai tool MCP.
- **Review mode**: usare `/review` prima di ogni commit.