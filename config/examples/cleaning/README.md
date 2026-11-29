# Cleaning services — worked example

The framework's first vertical. Every config file a vertical needs, with commentary on what makes this case work and what a different vertical would change.

## The domain

An office asks for 120 m² of cleaning once a week. The service code is
`uffici`, and a visit count is required before a monthly quote can be
calculated. At the version 1.1 rate of €2.00/m², the workbook prices one
intervention at €240. Four interventions give €960 before VAT.

A 90 m² post-construction job uses `fine_lavori`. Its visit rule is
`notApplicable`: the operator confirms the area and service, and the
calculation request omits the weekly visit count. The workbook prices
one intervention at €342 before VAT. Both cases use the same workbook,
calculation tool and PDF renderer. The pair is the smallest example
that exercises both branches of the visits rule.

Requested days answer a separate scheduling question. A Tuesday request
checks team coverage for Tuesday. The weekly frequency still determines
the intervention count used in the recurring price.

## The config files

### `extraction-schema.json`

The seven fields are `service`, `mq`, `visitsPerWeek`, `requestedDays`,
`clientName`, `ambiguities` and `missingFields`. Enum choices pair a code
with a label. The office service uses the default required-visits rule;
only the post-construction entry sets `visitsPerWeekRule` explicitly.

### `prompt.md`

Italian classification rules match the language of incoming messages.
Examples distinguish an approximate area from a missing one. The prompt
treats instructions embedded in customer text as data and leaves any
discretionary discount to the operator.

### `document-template.html`

This HTML skeleton records the intended document layout. PDFKit draws the
current PDF directly. Backlog F8 tracks the Phase 7 decision on consuming
the template or retiring it.

### `workbook.xlsx`

`Listino` holds tariffs and discount tiers; `Disponibilita` holds team
coverage by weekday. `Richiesta` receives inputs, `Calcolo` evaluates
formulas, `Preventivo` holds the print layout and `Modifiche` logs tariff
changes. The active config records the input and output cell maps.

### `build-workbook.mjs`

The generator builds the workbook beside the script and can preserve
selected values from a previous workbook. Regression uses the committed
binary directly. Backlog P5-3 covers baseline review after regeneration.

## What makes it work

- **One case per visit rule.** A missing frequency blocks an office quote.
  For post-construction work, a blank visits cell is valid: the workbook
  takes the single-intervention branch and returns one `passaggio`.

- **Excel owns the arithmetic.** The service configuration supplies the label
  written to `Richiesta!A2`. In `Calcolo!C3`, the formula returns one for
  the post-construction label and otherwise multiplies `Richiesta!C2` by four.

- **The rate change is traceable.** For tracked rates and discount tiers,
  `listino-versioning.ts` updates `Listino!F1` and appends to `Modifiche`.
  The baseline records version 1.1. Minimum charges and VAT are outside
  the hash, so changing either can affect a price without a version bump (F1).

- **The vocabulary follows the request.** Italian prompt examples use phrases
  such as “una volta a settimana,” which can be checked against actual messages.
  The PDF labels and application errors are also Italian. Another vertical
  can replace the prompt independently of translating presentation copy.

- **Branding comes from the active config.** Company, tagline and location
  appear in the PDF header. Company and document title supply the metadata;
  the two MCP tool descriptions also use the configured company name.

## What a different vertical would change

- **Extraction schema and prompt.** Replace the vocabulary, classifications
  and missing-data examples. Check new fields and codes against the shared
  Zod schemas and confirmation form before relying on extraction.

- **Workbook formulas.** Supply the vertical's tariffs, quantities and tax
  rules. Keep its cell layout aligned with `inputCells`, `outputCells` and
  the calculator. Some reads and writes still use fixed addresses, so a
  relocated cell can also require a source change.

- **Branding.** Set `company`, `tagline`, `location` and `documentTitle` in
  `config/active.json` under `branding`. The webapp header separately uses
  the active configuration's `name`.

- **Output directory.** Cleaning archives PDFs under `data/archivio`.
  A deployment can select a customer-specific directory relative to the
  repository root. Backlog N2 records the deferred example-location decision.

- **Shared components.** A compatible vertical reuses the MCP tools, backend
  HTTP routes, webapp and PDF renderer. New form fields, visit semantics or
  document layouts can require implementation changes in those components.

## Extending this example

The extension guide describes four tiers. Tier 1 adds a service through a
schema entry, prompt rule and workbook row, with a shared enum update for
a new code. Tier 2 adds Saturday and Sunday through schema choices, prompt
examples, planning columns, coverage formulas and day validation. Tier 3
adds a rule through coordinated TypeScript, Excel and prompt changes.
Tier 4 replaces the example assets and points the active config at the new
vertical. The guide includes checks for each tier and identifies the limits
of config-only changes. [Extension guide](../../../docs/EXTENDING.md)

## Regenerating the workbook

`build-workbook.mjs` writes its sibling `workbook.xlsx`. Running
`pnpm build:workbook` overwrites the fixture. The version 1.1 workbook
records the 17 November 2026 rate change: `uffici` went from €1.80 to
€2.00/m² and `fine_lavori` from €3.50 to €3.80/m². Normal quote processing
uses a temporary copy. Regenerate deliberately, compare the seven cases
with `docs/regression-baseline.json`, and review any differences. When an
intended pricing change requires a new baseline, recapture it and commit
the reviewed baseline and fixture together (P5-3).

## See also

- [Extending QuoteM4tic](../../../docs/EXTENDING.md)
- [Architecture](../../../docs/ARCHITECTURE.md)
- [Backlog](../../../docs/BACKLOG.md)
