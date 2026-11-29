# Publishing QuoteM4tic

Operational checklist for the first public release. Not code — this file captures the steps between "repo is ready"
and "repo is live" so they don't get lost.

## Before publishing

1. **Run the full acceptance sweep on master.**

   ```powershell
   pnpm -r build
   node scripts/regression.mjs
   (Get-FileHash config/examples/cleaning/workbook.xlsx -Algorithm SHA256).Hash
   ```

Expected: all builds green, regression 7/7, template SHA-256
`681D23E20C28FB83B0D1AEE891153D762D0CB33DB1B0843CA0C0C2369C5D744C`.

2. **Verify the sweep claims still hold.**

   ```powershell
   Select-String -Path packages/*/src/*.ts, packages/*/src/*.tsx -Pattern 'Nitida'
   Select-String -Path packages/*/src/*.ts -Pattern '"Uffici e negozi"|"Pulizia di fine lavori"'
   Select-String -Path packages/*/src/*.ts -Pattern 'data/|data\\'
   ```

All three should return no output.

3. **Confirm the docs render.** Open `README.md`, `docs/ARCHITECTURE.md`, `docs/EXTENDING.md`,
`config/examples/cleaning/README.md` in a Markdown previewer. Check that internal links resolve and the ASCII
diagram renders in a monospace block.

4. **Add a screenshot to `README.md` (optional but recommended).** A screenshot of the webapp at step 2 (Confirm the
fields) or step 3 (Result) tells a reader what they're looking at faster than the prose does. Place it under a
`docs/assets/` folder. Reference from README with `![Screenshot](docs/assets/webapp.png)` near the top. The
screenshot will show "Cleaning Services (example)" as the brand — that's the intended example identity.

## Creating the GitHub repository

1. **Create the repo under the `M4TIC-tech` org.** Name: `QuoteM4tic`. Public. No README initialization (the repo
already has one). MIT license (matches `LICENSE`).

2. **Push.**

   ```powershell
   git remote add origin https://github.com/M4TIC-tech/QuoteM4tic.git
   git push -u origin master
   git push --tags
   ```

The `--tags` push includes all phase tags (`v0.1-phase1` through `v0.6-phase6-complete`). They're part of the
project's history and demonstrate the phased construction.

3. **Set the repo's About section.** Short description: "Turn unstructured text into calculated documents. Uses
Excel as the calculation engine, so the AI never does math."
Topics: `llm`, `excel`, `mcp`, `typescript`, `quotes`, `document-generation`, `config-driven`.
Website: `https://m4tic.tech`.

4. **Pin the repo** to the M4TIC-tech org profile.

## Publication

1. **Publish the article** at `m4tic.tech`. The article draft isn't written yet; publishing the repo alone is fine.

2. **Announce** in whatever channel suits the first audience — LinkedIn, a mailing list, a message to the SMEs M4TIC
already works with. The announcement should lead with the problem ("AI is bad at math; here's a pattern that fixes
it"), not the framework name.

3. **Track first-response signals.** If the repo gets traction (stars, issues, PRs), the operational questions
shift:
- "How do I add my vertical?" → `docs/EXTENDING.md` should answer it.
- "Can you set this up for us?" → the M4TIC service offer.
- "Why doesn't it do X?" → `docs/BACKLOG.md` should acknowledge the gap if it's tracked, or a new issue if it isn't.

## What's not ready

- **No npm publication.** The framework is distributed as a source checkout. `package.json` scopes (`@quotem4tic/*`)
are workspace-local, not published to the registry.
- **No hosted SaaS.** Self-hosted only. See the "Status and limitations" section of `README.md` for the tracked
gaps.
- **No screenshots yet.** If the screenshot in step 4 wasn't added, the README's "Quick start" section has to carry
the reader alone. That's workable but not ideal.

## After publication

The next backlog priorities (`docs/BACKLOG.md`):

- **F1** — extend the version hash to cover minimum charges and VAT.
- **G3** — decide on rule-vocabulary expansion after a second vertical exists.
- **F5** — the rule vocabulary is closed at `required` / `notApplicable` for now; the second vertical will show
whether that's sufficient.
- **H2** — verify Node 22 compatibility before formally claiming it.

Phase 7 and beyond: the article, additional verticals, possibly a hosted option if there's demand. None of that is
required for the first publication.
