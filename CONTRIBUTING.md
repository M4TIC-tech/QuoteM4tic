# Contributing to QuoteM4tic

Thanks for considering a contribution.

## Code of conduct

Be respectful. Disagree about code, not about people. Assume good faith.

## Before you open a pull request

1. **Run the regression suite.** `node scripts/regression.mjs` must pass 7/7 against `docs/regression-baseline.json`. If it fails, the PR is not ready.
2. **Check the sweeps.** Read `docs/BACKLOG.md` and the commit history of the last phase. The project uses phased acceptance sweeps (see commit messages) to verify no domain leakage and no dead code. A PR that reintroduces a hardcoded service label, a hardcoded cell address, or a hardcoded path in source will be rejected.
3. **Keep the scope tight.** One concern per PR. Doc-only PRs welcome, but if a README claim turns out to be false against the code, fix the code rather than soften the claim.

## Where things live

- `packages/core/` — config loader (`config.ts`) and version helpers.
- `packages/mcp-server/` — MCP tools: `calculate_quote`, `render_quote`. Reads all domain data from `config/active.json` and the extraction schema.
- `packages/backend/` — HTTP API (`/api/extract`, `/api/calculate`, `/api/render`, `/api/open/workbook`, `/api/files/:filename`, `/api/config`).
- `packages/webapp/` — React UI. Reads the schema from `/api/config` at runtime.
- `config/` — the active vertical configuration and one worked example (`config/examples/cleaning/`).
- `scripts/` — regression harness. The workbook generator lives with its fixture, not here.

## Adding a vertical

See `docs/EXTENDING.md`. The short version: create `config/examples/<your-vertical>/` with four files (`extraction-schema.json`, `prompt.md`, `document-template.html`, `workbook.xlsx`), then point `config/active.json` at it. No source changes.

## Reporting bugs

Include:
- The commit hash (`git rev-parse HEAD`).
- The input that triggers the bug (customer message for extraction, field values for calculation).
- The expected output and the actual output.
- Whether `node scripts/regression.mjs` passes.

## External review

Before closing a phase, the plan is reviewed by at least one engineer not implementing the phase. This has caught real gaps (missing tasks, inconsistent patterns) at the plan stage. PRs that touch more than one package benefit from the same.

## License

By contributing, you agree that your contributions will be licensed under the MIT License (see `LICENSE`).
