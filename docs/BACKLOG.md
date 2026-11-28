# QuoteM4tic — Backlog

Items not on the critical path of the current phase, tracked here so they
are not forgotten. Status values: `open`, `fixed`, `deferred`, `wontfix`.

## Framework defects / known limitations

| ID | Category | Description | Status | Target |
|---|---|---|---|---|
| F1 | versioning | `listino-versioning.ts` hashes service rates and discount tiers only, not minimum charges (`Listino!C2:C3`) or VAT (`Listino!B7`). Changing a minimum or VAT does not bump `listinoVersion` or append to `Modifiche`. Quotes before and after such a change are indistinguishable. | open | Phase 7 |
| F2 | mutation | `calculate-quote.ts` used to mutate the input template. Fixed in Task 3.2a via session-copy. | fixed | Phase 3.2a |
| F3 | hardcoded path | `calculate-quote.ts` used to hardcode `data/nitida.xlsx`. Fixed in Task 3.2a via `resolveWorkbookPath`. | fixed | Phase 3.2a |
| F4 | hardcoded path | `server.ts` (MCP) used to require `data/nitida.xlsx` at startup. Fixed in Task 3.3 via config-resolved existence check. | fixed | Phase 3.3 |
| F5 | rule closure | The `visitsPerWeekRule` vocabulary is closed at `"required" | "notApplicable"`. Adding a third rule value requires coordinated changes in TS (`calculate-quote.ts`, `render-quote.ts`), Excel (`Calcolo!C3`), and the extraction prompt. See G3 for the policy decision. | open | after 2nd vertical |
| F6 | prompt path | The MCP server's `extract_request` prompt used to read `packages/mcp-server/prompts/extract.md`, duplicating `config/examples/cleaning/prompt.md`. Fixed in Task 4.4a. | fixed | Phase 4.4a |
| F7 | dead code | `packages/mcp-server/src/paths.ts` had three exports; two (`getRepoRoot`, `getWorkbookPath`) became dead after Phase 3.2a. Also had a misleading name once `getArchivioPath` was deleted. | fixed | Phase 5.3 |
| F8 | unused config | `active.json.documentTemplate` is a config field that no code reads today; the PDF renderer uses PDFKit directly (see `render-quote.ts`). Either consume the template in a future renderer (HTML→PDF via a headless browser or similar) or remove the field and the `document-template.html` file. | open | Phase 7 |

## Extensibility / future work

| ID | Category | Description | Status | Target |
|---|---|---|---|---|
| G1 | multi-day week | Adding Saturday/Sunday to the planner requires 2 schema lines + prompt edits + an Excel workbook change (extend `Disponibilita` columns, adjust `Calcolo` availability formulas). ~1h focused work, no TS refactor. | open | after 2nd vertical |
| G2 | onboarding | New service within an existing rule class (e.g. `sanificazione` with `notApplicable`) requires: schema entry, prompt classification rule, `Listino` row, widen `VLOOKUP` range. ~30 min. Document the checklist in Phase 6. | open | Phase 6 |
| G3 | rule vocabulary | After 2nd vertical, decide: (a) keep closed, (b) expand incrementally one rule per quarter, (c) build a mini rule-engine in config. Current recommendation: (a) for v1, revisit at 2nd vertical. | open | after 2nd vertical |
| G4 | formula standard | The Excel workbook formulas are code (`build-workbook.mjs`) but not templatized. Adding a service or rule requires editing `build-workbook.mjs` or hand-editing `workbook.xlsx`. A "how to author a workbook for a new vertical" guide is Phase 6 work; a formula-extension framework is Phase 7+. | open | Phase 6 / 7 |

## Deferred decisions

| ID | Category | Description | Status | Target |
|---|---|---|---|---|
| N2 | output location | Move `outputDirectory` from `"data/archivio"` to `"examples/cleaning/output"` so PDFs live alongside the vertical's config. Deferred because `data/archivio/` is already gitignored and the current location works. | deferred | after publication |
| H1 | toolchain | The repo uses pnpm 12.14.0; 12.21.0 available. Pin in `packageManager` field and document Node version in `engines` during Phase 6 README. | deferred | Phase 6 |
| H2 | node version | Node 24.16.0 is the tested runtime. The README will document "Node 22+ is expected; Node 24.x is verified." Test on Node 22 before formally publishing a "Node 22 compatible" claim. | deferred | Phase 6 |
| N3 | extraDiscount | `extraDiscount` is a human-only input: the extraction prompt instructs the LLM not to extract it, and the user types it in step 2. It does not belong in `extraction-schema.json` (which describes LLM output), and is not vertical-specific domain data. Kept hardcoded in `App.tsx` by design. If a future vertical needs a differently-named or differently-bounded manual override, revisit: either generalize the "manual override" concept into config, or accept per-vertical UI copies. | deferred | after publication |
| N4 | rule display copy | The webapp displays `"Intervento singolo"` when `visitsPerWeekRule === "notApplicable"`. This is UI copy tied to a rule value. If the rule vocabulary expands (F5), either add a `label` field alongside each rule value in the extraction schema, or maintain a rule→display-string map in the webapp. | deferred | after F5 resolution |



## Code cleanup (Phase 5)

| ID | Category | Description | Status | Target |
|---|---|---|---|---|
| P5-1 | paths.ts | `getWorkbookPath` and `getArchivioPath` are now unused in `calculate-quote.ts` but remain in `paths.ts`. `getArchivioPath` is still used by `render-quote.ts` for PDF filename construction. Delete or refactor as part of Phase 5 cleanup. Fixed in Phase 5.3 by renaming to libreoffice-locator.ts and deleting the dead exports. | fixed | Phase 5 |
| P5-2 | sheet literals | `calculate-quote.ts` still locates sheets via literal names (`"Listino"`, `"Richiesta"`, `"Calcolo"`, `"Preventivo"`). Structural but config-able. Refactor to read sheet names from `active.inputCells` / `active.outputCells` during Phase 5. Fixed in Phase 5.1+5.2 via requireSheets and active.sheets. | fixed | Phase 5 |
| P5-3 | stale fixtures | `docs/regression-baseline.json` was captured at workbook version 1.1. If the workbook is regenerated via `build-workbook.mjs` in a later phase, the version hash will differ and the baseline must be recaptured. | open | Phase 5 / 6 |

## Phase 5 closures (recorded 2026-11-28)

Phase 5 removed the last hardcoded domain references and dead code:

- Config loader moved to `@quotem4tic/core`; backend no longer depends on `@quotem4tic/mcp-server` (5.0).
- Sheet names and archival directory moved to `active.json` via `requireSheets` (5.1+5.2).
- `paths.ts` renamed to `libreoffice-locator.ts`; dead exports removed (5.3).
- `build-workbook.mjs` moved beside its output; `package.json` script updated (5.4).
- `branding` block added to `active.json`; PDF header, PDF metadata, and MCP tool descriptions read from it; `NITIDA_WORKBOOK` env var renamed to `QUOTEM4TIC_WORKBOOK` (5.6).

Final sweep (nine checks) passed: no `Nitida` string in `packages/*/src/`, no hardcoded `data/` path, no `paths.ts`/`paths.js` import, no hardcoded Italian service label, no leftover commit-message files in git history. Regression 7/7 against the v1.1 workbook baseline. Tag: `v0.5-phase5-complete`.
