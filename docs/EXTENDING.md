# Extending QuoteM4tic

Four kinds of change carry different costs. Adding a tariff row, extending
the planning week, changing a pricing rule and replacing an entire workbook
exercise different parts of the system.

## The four tiers

These are planning estimates, before testing. They assume familiarity with
the cleaning workbook. A new data model or document layout needs its own estimate.

| Tier | Change | Rough effort | Code changes in the current checkout |
| --- | --- | --- | --- |
| 1 | Add a service using an existing rule | ~30 min for example data | A new code also needs the shared service enum. Single-visit formulas must recognize its label. |
| 2 | Add Saturday and Sunday | ~1 hour for planner edits | Extend the day enum. Supporting six or seven visits also changes validation and the form. |
| 3 | Add a visit-rule value | 2–4 hours for a small rule | Coordinate TypeScript, extraction instructions and workbook formulas. |
| 4 | Add a vertical | ~half a day for a compatible workbook | Config-only where field names, accepted codes, cell layout, visit rules and PDF layout already fit. |

## Tier 1 — Add a service

Suppose a cleaning business offers one-off disinfection at €4.50/m² with a
€100 minimum. The service code is `sanificazione`. Its workbook lookup
label is `Sanificazione straordinaria`. These values are a proposed example.

1. In the extraction schema, find the `service` field and append an entry
   to `values`. Keep the existing entries and use the same label in Excel.

   ```json
   { "code": "sanificazione", "label": "Sanificazione straordinaria", "visitsPerWeekRule": "notApplicable" }
   ```

2. Add a classification instruction to `prompt.md`:

   > Classifica 'sanificazione', 'disinfezione', 'igienizzazione' come sanificazione.

   Include the new service in the single-visit instructions. Extraction
   should return `visitsPerWeek: null` without flagging it as missing.

3. Extend `ServiceType` in `packages/core/src/schemas/quote.ts` with the
   new code. Extraction, calculation and rendering reuse that enum. Review
   the per-service refinements in `extract.ts` for equivalent validation.
   A schema-only change puts a new option on screen but leaves the API
   unable to accept that option.

4. Populate the vacant row 4 of `Listino` without shifting the VAT or
   discount rows. The four cells in order are:

   | Service | €/m² | Minimum € | Notes |
   | --- | ---: | ---: | --- |
   | Sanificazione straordinaria | 4.50 | 100 | Intervento singolo |

   Widen both `VLOOKUP` calls in `Calcolo!C2` from `Listino!$A$2:$C$3` to
   `Listino!$A$2:$C$4`. One lookup reads the rate and the other the minimum.
   Add the label to the service dropdown on `Richiesta`.

5. Extend the workbook's one-off service test. In the cleaning generator
   `isFineLavori` compares a literal service label. `Calcolo!F1` checks for
   missing visits, `C3` determines the intervention count and `C5` determines
   the frequency discount. The `Preventivo` sheet also uses that test to
   display frequency. Include the new label at each of those points.
   Otherwise the tool can correctly omit visits and still get a missing-data
   result or the wrong price from Excel.

6. Rebuild affected packages after TypeScript changes, restart the backend
   and reload the form. Run `node scripts/regression.mjs` and compare all
   seven cases with the cleaning baseline. Then test the new service itself.

   For example, request disinfection of 20 m² once. Check the extracted
   code, single-intervention display, absence of visits in the request,
   one intervention and €100 before VAT. At 40 m² the rate should win
   over the minimum and produce €180 before VAT.

**Version consequence.** Adding row 4 alone does not bump `listinoVersion`.
`readTariffs` reads service rows 2 and 3 and the discount tiers at rows
11–15. With those values intact, version 1.1 and all existing case outputs
can remain valid. The seven cases do not cover the new service. If the
version must reflect its rate, extend the snapshot and test the version
transition as a code change. See F1 for the related minimum/VAT omission.

## Tier 2 — Add Saturday and Sunday

First settle the scheduling requirement. One Saturday visit needs a sixth
day **choice**. Daily visits across an entire week also need a seventh
allowed visit **count**. A weekday selection and a visit count are separate
fields in the current API.

1. Extend `requestedDays.items.values` in the extraction schema with
   `{"code":"sab","label":"Sabato"}` and `{"code":"dom","label":"Domenica"}`.
   Append them after Friday to preserve the confirmation form's ordering.
2. Add `"sab"` and `"dom"` to the shared `RequestedDay` enum in `quote.ts`.
   Both extraction and calculation validate against it. The checkboxes
   themselves already take their labels and values from the schema.
3. Update the extraction prompt's planning window to `lunedì–domenica`.
   Define `tutti i giorni` as seven and `tutti i giorni lavorativi` as five
   if both are supported. Replace the old out-of-range examples. A request
   for Monday through Saturday should retain six explicit days.
4. Add Saturday and Sunday columns after Friday on `Disponibilita`. Enter
   the team coverage for each new day. Extend the coverage formatting and
   the day choices offered by the workbook.
5. Extend `Calcolo!C12` so its `SEARCH` tests recognize both codes and its
   coverage counts include the new columns. In `build-workbook.mjs` the
   `planningDays` array supplies those tests. Update the generator's ranges
   and weekly data if it will be used to recreate the workbook.
6. For six or seven visits, raise the `VisitsPerWeek` maximum in `quote.ts`,
   the numeric bound in the extraction schema, the workbook visits validation
   and the webapp's maximum, `badVisits` check and range messages. Review the
   discount policy for six and seven visits before widening the tier lookup.
   Extend version tracking if those tiers must affect the tariff hash.

Test single-day Saturday and Sunday requests, Monday through Saturday and
a full week. Include an uncovered weekend day to distinguish partial from
full availability. Compare recurring prices independently of coverage.

Regeneration changes fixture bytes and can change version or results
(P5-3). Compare the existing baseline first. Recapture only after intended
changes have been reviewed. A planner-only change may leave every baseline
field equal because `disponibilita` is excluded.

## Tier 3 — Add a new `visitsPerWeekRule`

Consider a service that always requires two interventions. A proposed
`fixedPassaggi` rule with a count of 2 needs a defined representation.
A string such as `"fixedPassaggi: 2"` has no special meaning today.
Any rule other than `notApplicable` currently follows the required-visits path.

Agree on what the operator sees, what extraction returns and what Excel
charges before changing any one layer:

- **Config and schema.** Define how to encode the rule and its count.
  Extend the field-value type in core if the count is a separate property.
- **Extraction.** Update the vertical's `prompt.md` and examples. Specify
  whether a customer-supplied frequency conflicts with the fixed count.
  Adjust `extract.ts` if the validated response or missing-field rules change.
- **Calculation.** Handle the rule in `calculate-quote.ts`. Decide whether
  a supplied visit count is rejected. Extend the Zod input/output contracts
  in `quote.ts` if another field must cross the tool boundary.
- **Workbook.** Add the branch in `Calcolo!C3` and reconcile `F1`, frequency
  discount and the printable sheet. Two interventions per job and two
  visits each week produce different monthly totals.
- **Form and PDF.** Extend the confirmation form's visit-field handling.
  Update the frequency label in `render-quote.ts`. Test that the same unit
  appears on the form, in the calculated result and in the PDF.

Add cases for a valid fixed-count request and a conflicting manual count.
Run the original seven cases as well. F5 tracks the closed rule vocabulary;
G3 defers a general rule-engine decision until a second vertical supplies
evidence for one.

## Tier 4 — Add a new vertical

Copy the cleaning example into `config/examples/<your-vertical>/`. Treat
the four runtime/design assets as separate deliverables:

| File | Question it answers |
| --- | --- |
| `extraction-schema.json` | Which fields and options describe the request? |
| `prompt.md` | How should phrases, missing values and ambiguity be classified? |
| `document-template.html` | What should the document look like? The shipped renderer implements its layout in PDFKit. |
| `workbook.xlsx` | Which formulas turn confirmed inputs into prices, taxes and a total? |

The adjacent generator is optional authoring code specific to cleaning.
Copying it also copies its tariff, formula and sheet assumptions.

Edit `config/active.json`. Set the vertical identifier and form display
name, branding, config-relative asset paths, sheet roles and cell maps.
Set the archive relative to the repository root. Restart the backend.

A compatible vertical can reuse the present request, calculation and PDF
shape. New service codes need shared enum changes. Arbitrary extraction
fields need both a Zod contract and UI controls. Moving most cells requires
adjusting the calculator's actual reads and writes. A new PDF layout
requires changing the renderer. A new frequency rule belongs to Tier 3.

**Acceptance checklist**

- Extract a sample of realistic messages, including incomplete and
  contradictory requests. Check both field values and missing-field lists.
- Open the confirmation form. Verify every intended field can be displayed,
  corrected and submitted, and that the backend accepts its codes.
- Compare calculations with hand-computed reference amounts at minimums,
  discount boundaries and the applicable tax rate.
- Generate a PDF. Check the header, metadata, labels, printed amounts,
  price-list version and download from the configured archive.
- Establish a baseline for the new vertical with its own inputs and expected
  version. The checked-in harness assumes cleaning's codes and version 1.1.
  Keep the cleaning baseline available for testing the cleaning example.

## What NOT to do

- Defer a general rule engine until a second vertical demonstrates the need
  (F5/G3). A concrete rule with testable inputs is easier to evaluate.
- Keep Italian presentation copy in the UI under Decision Q2. Domain labels
  belong in the schema; localization is separate future work.
- Keep executable discovery in `libreoffice-locator.ts`. For a non-default
  installation, first expose the executable on `PATH`. Vertical config
  describes the business rather than the host installation.
- Regenerate a workbook deliberately. Review fixture, version and regression
  differences together. A blanket baseline overwrite can bless a pricing error.

## See also

[Architecture](ARCHITECTURE.md) · [Backlog](BACKLOG.md) · [Contributing](../CONTRIBUTING.md)
