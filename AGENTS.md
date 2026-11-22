# Preventivo Nitida — project brief

## Cos'è
Un sistema locale che trasforma richieste di preventivo in linguaggio naturale
(WhatsApp, email, appunti telefonici) in preventivi PDF calcolati tramite Excel.

## Architettura
- **Excel** (`nitida.xlsx`): listino, disponibilità squadre, formule, template.
- **MCP server** (TypeScript, `preventivo-mcp`): espone `calculate_quote` e `render_quote`.
- **Backend locale** (Express su `127.0.0.1`): tre endpoint `/api/extract`, `/api/calculate`, `/api/render`.
- **Web app** (HTML/JS): interfaccia per Anna.

## Regole inviolabili
- L'LLM **non calcola mai**. Estrae solo dati. I calcoli sono in Excel.
- Un campo mancante è `null`, **mai** `0`. Se manca un dato, il preventivo si blocca con "DATO MANCANTE".
- Il listino e il template Excel non escono mai dalla macchina locale.
- Ogni PDF porta con sé la `listino_version` usata al momento del calcolo.

## Stack e convenzioni
- TypeScript strict, ESM, pnpm workspaces.
- Zod per schemi, `tsup` per build, `tsx` per dev.
- Nessuna dipendenza esterna non dichiarata.
- Verifica sempre con `pnpm build` e `pnpm demo` prima di considerare un task finito.

## Definition of done per ogni task
- `pnpm -r exec tsc --noEmit` passa.
- Il comportamento richiesto è verificabile tramite una demo o un test manuale documentato.
- Nessuna modifica a file non menzionati nel task.

## Non-goals (fuori scope)
- Deployment cloud, autenticazione, multi-utente.
- Integrazione WhatsApp/email (è v2).
- Riconciliazione estratto conto (è un problema separato).