# Architecture

QuoteM4tic separates reading a message, calculating a price and rendering the confirmed result.

## The three-layer principle

```text
Customer message
  -> LLM extraction       config: extractionPrompt, llm.model
  -> Human confirmation   config: service options, days, visit rule
  -> Excel calculation    config: workbookPath, sheet names
  -> PDF rendering        config: branding, service label, VAT cell
  -> Archived PDF         config: outputDirectory
```

Extraction can express uncertainty about the service or area. Excel needs
concrete inputs. The confirmation form is the boundary between the two.
A PDF carries the resulting amounts and price-list version so that its
recipient can identify the pricing basis without seeing the customer message.

Phase 3 introduced config reads in the MCP server. Phase 4 connected the
backend and webapp. Phase 5 moved the loader to core and removed the remaining
legacy paths and branding identified by the acceptance sweeps.

## `config/active.json`

| Field | Purpose and current consumer |
| --- | --- |
| `vertical` | Short code identifying the active vertical, currently `cleaning`. |
| `name` | Human-readable name displayed in the webapp header. |
| `branding` | `company`, `tagline` and `location` supply the PDF header. `documentTitle` and `company` form the PDF title. The company is also the PDF author and appears in both MCP tool descriptions. |
| `workbookPath` | Path under `config/` to the source workbook used for calculation and the workbook-open endpoint. |
| `extractionPrompt` | Path under `config/` to the Markdown instructions used by the backend and the MCP prompt. |
| `documentTemplate` | Path under `config/` to the example HTML design. The current PDFKit renderer draws its layout directly. |
| `extractionSchema` | Path under `config/` to the JSON field descriptions used for service and weekday choices. |
| `outputDirectory` | Repository-root-relative path for PDF creation and download. |
| `sheets` | Worksheet names for the `request`, `listino`, `calcolo` and `preventivo` roles. |
| `llm` | Records `provider` and `model`. The backend calls the Groq endpoint. A nonempty `GROQ_MODEL` overrides `llm.model` and the model log identifies its source. |
| `inputCells` | Documents each input as `{ sheet, cell }`. The current calculator writes fixed addresses on the configured request sheet. |
| `outputCells` | Documents the corresponding reads. Availability uses the configured cell on the calculation sheet. The PDF VAT-rate lookup uses both configured sheet and cell. |

**Validation.** `loadActiveConfig()` reads and parses JSON. Callers invoke
`requireSheets` and `requireBranding` to check their required members.
The MCP server checks branding at startup before constructing its tools;
rendering checks it again for the current document. Calculation checks sheet
roles before making a temporary copy. An incomplete block raises an error
at its check site.

**Lifecycle (R1).** The core loaders read from disk on every call.
`GET /api/config` returns fresh `{ active, schema }`. The backend's LLM module
loads the prompt and model on first extraction and caches them for the life
of the process. MCP tool descriptions also retain their startup branding.
Restart the backend after configuration edits, then reload the webapp.
[Config loader](../packages/core/src/config.ts)

## The extraction schema

The root `fields` array describes `name`, `type`, `required` and `nullable`.
A numeric field can specify `min`, `max` and `integer`. Enum values pair a
machine `code` with a display `label`. An array describes its elements in
`items`. The form uses `requestedDays.items.values` for its checkboxes.

A service can carry `visitsPerWeekRule: "notApplicable"`. For that rule the
UI omits visits from the calculation request. An absent rule takes the
required-visits branch. An unknown area in extraction is `null`; zero would
be an actual numeric input that fails the positive-area check.

The schema describes the input vocabulary. Excel describes its price.
The backend also validates model output against `ExtractRequestOutput` in
core. Its Zod definition supplies the JSON contract sent to Groq.
[Cleaning field definitions](../config/examples/cleaning/extraction-schema.json)

## The cell-address contract

For the cleaning example, the service label goes into `Richiesta!A2`,
the area into `B2`, visits into `C2` when applicable, requested days into
`D2` and the extra discount into `E2`. The calculation sheet exposes
the status at `F1` and monetary/count results across `C2:C10`.

Changing `sheets.request` redirects the calculator to another worksheet.
Changing just `inputCells.mq.cell` does not redirect its `getCell("B2")` write.
Check both the declared map and the active reader or writer before moving a
cell. The versioning helper also depends on the cleaning price-list layout.

P5-3 tracks fixture regeneration. Compare recalculated cases with the
existing expectations before adopting a regenerated workbook or a new baseline.
[Calculation implementation](../packages/mcp-server/src/calculate-quote.ts)

## Versioning and the `Modifiche` log

`readTariffs` snapshots names and rates in `Listino!A2:B3`. With the expected
tier header at `A10`, it includes the five discount tiers in `A11:B15`.
The helper hashes the serialized snapshot using SHA-256. It compares this
tariff hash with `Listino!F2`. The acceptance sweep separately hashes the
entire XLSX file to detect any change to the fixture bytes.

A changed snapshot increments the minor version in `Listino!F1`, updates
`B8`, saves the hash and timestamp, and records changed entries in `Modifiche`.
The fixture records the 17 November 2026 change from 1.0 to 1.1: office
cleaning went from €1.80 to €2.00/m² and post-construction from €3.50 to €3.80/m².

F1 tracks a versioning gap for Phase 7. Minimums (`Listino!C2:C3`) and VAT
(`Listino!B7`) can affect a total without changing this hash. A third
tariff added at row 4 also falls outside the two-row snapshot.
[Versioning implementation](../packages/core/src/lib/listino-versioning.ts)

## The session-copy model

Each `calculate_quote` request creates a UUID-named directory under the OS
temporary directory. It copies the fixture to `workbook.xlsx` there, reads
that copy with ExcelJS, writes inputs and clears cached formula results on
the calculation and quote sheets.

Headless LibreOffice uses a session-local profile and conversion directory.
A per-copy lock guards the conversion. The tool reads the recalculated copy,
checks its version and validates the results before returning them.
The outer cleanup runs even on failure and removes the session on a
best-effort basis.

Two simultaneous quotes therefore have distinct inputs, output files and
LibreOffice profiles. Neither calculation saves into the template.
An explicit workbook-generator run or a human edit can change the fixture.
[LibreOffice conversion](../packages/mcp-server/src/libreoffice.ts)

## The regression suite

`node scripts/regression.mjs` starts the built MCP server over stdio and
calls `calculate_quote` for seven fixed inputs. It checks success, finite
numbers, version `1.1` and the applicable visit count, then prints JSON.
Acceptance compares `workbookVersion` and the complete `cases` array with
the baseline. `generatedAt` is a timestamp for that run.

The comparison retains these fields:

- `ok`, `errors`, `prezzoIntervento`, `passaggi`, `imponibilePrimaSconto`
- `scontoTier`, `imponibileTier`, `scontoExtra`, `imponibile`, `iva`, `totale`
- `listinoVersion` and `visitsPerWeek` when applicable

`disponibilita` depends on the team schedule and is excluded.
The `--write` option replaces the baseline and belongs to deliberate recapture.
[Harness](../scripts/regression.mjs) · [Baseline](regression-baseline.json)

## The acceptance-sweep methodology

Phase closure combines package builds, case comparison, a fixture SHA-256
check, scoped searches for domain strings and paths, and a clean Git status.
Phase 3.6 removed a service-label map from rendering. Phase 5.6 moved the
PDF metadata and tool branding to config after a source search found the old name.
The search patterns and directories define what a passing sweep establishes.
Shared enums, workbook coordinates and the PDF layout still have code owners.

## Package boundaries

Core has no workspace dependency. It owns the Zod contracts, config loader
and versioning helpers. The backend, MCP server and webapp each depend on
core. Moving the loader there in Phase 5.0 removed the backend's workspace
dependency on the MCP server.

At runtime the browser uses HTTP, the backend launches the built MCP server
and communicates over stdio, and the server invokes LibreOffice locally.
That runtime chain explains why a backend-only source checkout still needs
the built MCP entry point to calculate a quote.
