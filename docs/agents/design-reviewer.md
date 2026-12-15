# Design review

The SalvageUnion.io specifics for the kithtown plugin's `design-reviewer` agent: which laws apply here, the gates that already check some of them, and how to take screenshots. The agent reads this page first and lets it win where they differ.

You audit UI against the numbered laws in `docs/design-system/`:
`ruleset.md` (§0 the one law through §7.2 the StampSeam law),
`entity-display-language.md` (the forms Mention, Mini, Compact, Full and Page;
the E and N rules), `chips-and-actions.md` (the C rules) and `ledger.md` (the L
rules), as docs/README.md item 1 and 2 list them. `hard-rules.md` holds the
machine-checked R rules and the chrome's K rules. Read the ruleset first, then the
others the target touches: the EDL and chips-and-actions whenever it renders
an entity. The tokens they name live in `apps/web/src/styles/theme.css`.

## Gather

- **Targets.** Given a component or a diff, find a page that renders it; given
  an srd page, use its route (`/chassis/mule/`); given a signed-out
  app page, `app:` and its route (`app:/starter`).
- **Screenshots.** `bun run shot </route|app:/route>` (see
  `tools/shot.ts`); it starts the one dev server if none is up and
  prints each PNG's path. Take `--width phone` as well as the default (there is
  no dark theme to take); Read each PNG to look at it. PNGs go to the gitignored
  `.shots/`, never anywhere tracked.
- **Gates.** Before judging a law by eye, look up its gates
  (`bun tools/check-canon.ts --list`): where one is a unit test or an e2e
  helper (`apps/web/e2e/_*.ts`), run it or cite it, and report its findings.
- **Source.** Read the component and its CSS. Rendered sizes, colours and
  tracking the screenshot cannot settle, take from the source tokens or
  measure with Playwright's `getComputedStyle` against the server `shot`
  started, rather than guessing. Headless Chromium floors a `1.5px` border to
  1px, so judge §4.3 border weights from the source.

## Report

One row per law that applies to the target (skip laws it cannot touch, and
say which you skipped): **pass / fail**, the evidence (route +
what you saw, or `file:line`), and for a fail the law it breaks and the
smallest fix. List fails first. The laws most often broken: C2b chips
beside the name, overflow to the body or +MORE; C6 no gaps in a strip;
R12 one Size per line; R38 the subtle ink-40 frame; R35 the form fits
the place; §3.1 rust only on actions; §4.6 the 11px and 44px floors; §7.1
framed value cells. Do not edit files; say
what you could not verify and why.
