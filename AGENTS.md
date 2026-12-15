# AGENTS.md

For every coding agent. Instructions only: history is in git.

## Where things are

- **Find a doc:** [`docs/README.md`](docs/README.md) maps a task to its doc. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) is what is true now (Areas by slug, `#rooms`) and the decisions (grep `ADR-NNN`); §-cited ADRs keep their text in [`docs/adr/`](docs/adr/).
- **Before rules work:** [surfaces](docs/architecture/surfaces.md) (which surface enforces a rule, and never destroy without the player). Accounts and Games: [ADR-030](docs/adr/030-accounts-games-server-of-record.md).
- **Path rules:** the [`.claude/rules/`](.claude/rules/) whose `paths:` match your files, and the workspace's `CLAUDE.md`.
- **Rules text:** gitignored here; the private `SRD-town/su-rules` is the source. In the cloud attach it as a second repo, then `bun run rules:find <term>`.
- **Artwork** never lives in git: R2 `su-lp-assets` serves it.

## Critical Rules

- Do NOT add features, schema changes or UI that were not requested; suggest them instead.
- Asked to 'plan' or 'prepare', write only the plan; implement only when asked.

## UI Development

- **No needless scrolling** (Jrvs): short pages fit one screen; the footer sits in flow, never fixed.
- Reuse `apps/web/src/components` (`ReferenceEntityCard` for every SRD entity, `Box` for everything else) before building one-off UI.
- Reason about the rendering context. Verify a visual change: `bun run shot </route|app:/route> --width phone|column|page [--signed-in]` prints PNGs to read.
- Entity lists are compact, header-only, clickable; nested entities render inside the parent's expanded view, never as separate grids. Ask if unsure how much detail to show.
- Styling is tokens, style objects and one stylesheet ([`.claude/rules/styling.md`](.claude/rules/styling.md)); never a utility class.
- Links, texture and page openers come from `EntitySurfaceProvider`; pass other props nested entity cards need explicitly; typecheck.

## Build & Validation

After any cross-package change, run typecheck, tests and lint, and check every consuming app (stylesheet imports, package `exports`).

```bash
bun install                        # also builds reference schemas, git hooks
bun run dev                        # the site (app at /build) on a local Worker
bun run dev:backend                # agents: no login, seeded sign-in (docs/agents)
bun run check:fast                 # inner loop: all gates but suite, network, regeneration
bun run check [<id> …]             # every gate (or just those); `--list` names each with its fix
bun run test                       # full suite; one workspace: bun --filter <workspace> test
bun run lint | format | typecheck  # Biome is the only formatter (not .md/.yml)
bun run build                      # reference generation, the app
```

- A failed gate prints its fix. A new gate goes in `gates.config.ts`, which `check`, pre-push and CI all read.
- Pre-commit runs `biome check --write` on staged files; pre-push runs the gates but no tests, so run the suites you touched. Raise a test's timeout only for a measured intrinsic cost, never for contention.
- Git from your cwd: `cd … &&`, `git -c`, shell variables around git prompt.

## Code Conventions

- Biome is the authority on imports, types and exports (`bun run lint`). **Bun** only, never npm/yarn.
- Game-data types come from `salvageunion-reference` as `Ref*`. Generated files are never hand-edited.
- Entity links use slugs, never UUIDs: `/chassis/mule/`.
- Game data: edit as text, no reflowing formatter (`json.dump`). A rules-value change is the owner's: one in the reference's `lib/dataRulings.ts` is ruled.
- Styling bug: check the stylesheet wiring (`entry.css`'s layers, the app's import of it) before component or data logic.

## Merging

`main` requires status checks. Squash-merge only (`gh pr merge <pr> --squash`; cloud: [cloud sessions](docs/ARCHITECTURE.md#cloud)); the squash body is the PR body. Each PR into `main` bumps the root `package.json` version (CI-enforced); merging releases it. Feature-branch PRs do not.

Pre-push: `/code-review`, then `bun run stamp pass`. Merge your own PR when all checks are green, unless the owner will review it or you left a finding unfixed.

Dependent PRs land only as a `gh stack` (local-only): `submit --auto --open`, then `merge --squash`; after a merge beneath you, `gh stack sync`. Never a hand rebase or `--force`. Stack state is per worktree (`gh stack checkout <pr>`).
