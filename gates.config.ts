/**
 * The one gate registry, run by the Kith Framework's runner (`kithtown/gates`):
 * `bun run check` (profile `full`), `bun run check:fast`, lefthook's
 * pre-push (`--profile=pre-push`), CI's static-checks job (`--profile=ci
 * --areas=…`) and the nightly run (`--profile=nightly`) all read this list,
 * so no path keeps its own. Add a gate HERE, nowhere else.
 *
 * Profiles: `full` everything but the nightly-only checks; `fast` the inner
 * loop (no suite, no network, no regeneration); `pre-push` fast plus
 * generated-file drift; `ci` everything but the suite, which CI's own
 * `coverage` job runs; `nightly` the checks too slow for a PR, or that
 * reach a service outside this repo (Discord's Activity proxy).
 *
 * Order is launch order, so the long-running checks start first.
 * `generated` REWRITES committed files to diff them, so it runs first and
 * alone (`first`). Before any check, `prepare` brings the reference
 * package's generated files (gitignored build output half the checks read)
 * current once, so parallel checks never race to do it.
 *
 * Usage: `bun run check [<id> …] [--profile=<p> | --fast] [--areas=a,b]
 * [--skip=a,b] [--jobs=N] [--list] [--verbose]`
 */
import {
  type CheckSpec,
  defineGates,
  docDrift,
  fileSize,
  migrations,
  observability,
  testLayout,
  workflows,
} from 'kithtown/gates'
import {
  CLAUDE_MD_BUDGET,
  COLLAPSED_DOCS,
  OVER_BUDGET as DOC_OVER_BUDGET,
  RULE_BUDGET,
} from './tools/docBudgets'
import { DOC_RULES, LIVE_DOCS } from './tools/docRules'
import { ENVIRONMENTS, RETIRED_SECRETS, SECRET_SENTINEL } from './tools/environments'
import { MAIN_RULESET } from './tools/mainRuleset'
import { checkPathFilters } from './tools/workflowPathFilters'

const ALL = ['full', 'fast', 'pre-push', 'ci'] as const
const REPO_INVARIANT = ['code', 'docs'] as const

/**
 * The registry. Order is launch order, so the long-running checks start first.
 * To add a gate, add it HERE — nowhere else lists checks.
 */
export const CHECKS: readonly CheckSpec[] = [
  {
    id: 'generated',
    guards:
      'committed generated files match their generators (registry block, route tree, Worker types)',
    fix: 'commit the files it just regenerated; never hand-edit a generated file; `bun tools/check-generated.ts --force` re-runs every generator',
    cmd: ['bun', 'tools/check-generated.ts'],
    first: true,
    // A failure leaves the regenerated files in place, so the rest still report.
    blocks: false,
    areas: ['code'],
    profiles: ['full', 'pre-push', 'ci'],
  },
  {
    id: 'test',
    guards:
      'the full test suite, every workspace (tools/ is one), each held to its line-coverage floor — what CI runs',
    fix: 'fix the test, or add tests to reach the floor (FLOORS in tools/run-coverage.ts); `bun --filter <workspace> test` reruns one workspace',
    cmd: ['bun', 'run', 'test:coverage'],
    profiles: ['full'],
  },
  {
    id: 'test-workerd',
    guards:
      "the rooms' Durable Object wiring inside workerd (apps/web/vitest.config.ts); CI's coverage job runs it by id",
    fix: 'fix the test; `bun --filter web test:workerd` reruns it',
    cmd: ['bun', '--filter', 'web', 'test:workerd'],
    areas: ['code'],
    profiles: ['full'],
  },
  {
    id: 'typecheck',
    guards: 'TypeScript across every workspace and test/',
    fix: 'fix the type error',
    cmd: ['bun', 'run', 'typecheck'],
    areas: ['code'],
    profiles: ALL,
  },
  {
    id: 'astro-check',
    guards:
      "the `.astro` shells' types (`astro check` on TypeScript 6's API until 7.1 ships one, #1795)",
    fix: 'fix the type error it prints in apps/web/astro/',
    cmd: ['bun', '--filter', 'astro-check', 'check'],
    areas: ['code'],
    profiles: ALL,
  },
  {
    id: 'knip',
    guards: 'no unused files, exports or dependencies',
    fix: 'delete what it lists; docs/ARCHITECTURE.md#dead-code covers the two exceptions',
    cmd: ['bun', 'run', 'knip'],
    areas: ['code'],
    profiles: ALL,
  },
  {
    id: 'biome',
    guards:
      'lint, format, import order and the GritQL rules in packages/gates/biome/ (`biome ci .`)',
    fix: '`bun run format`, then fix what remains',
    cmd: ['bunx', 'biome', 'ci', '.'],
    profiles: ALL,
  },
  {
    id: 'data',
    guards: 'the reference dataset: ids, slugs, references, orphans, parity, …',
    fix: 'fix the data: each diagnostic names the file and record; `bun packages/salvageunion-reference/tools/validate.ts --only=<id>` reruns a subset',
    cmd: ['bun', 'tools/validate.ts'],
    cwd: 'packages/salvageunion-reference',
    areas: REPO_INVARIANT,
    profiles: ALL,
  },
  {
    id: 'rules-fidelity',
    guards:
      'every prose string in the dataset has a verdict in fidelity.lock.json for its current text (checked against the books)',
    fix: 'where the rules extract exists: `bun tools/check-rules-fidelity.ts --update`, then commit packages/salvageunion-reference/fidelity.lock.json; a deleted string needs only `bun tools/check-fidelity-lock.ts --prune`',
    cmd: ['bun', 'tools/check-fidelity-lock.ts'],
    areas: REPO_INVARIANT,
    profiles: ALL,
  },
  {
    id: 'rules-fidelity-books',
    guards:
      "every lock entry's verdict and stamp are what the books give now (a hand-written entry fails); passes with a notice where no rules extract or su-rules checkout is present",
    fix: '`bun tools/check-rules-fidelity.ts --update`, then commit the lock; a changed verdict is a prose fix or a ruling to review first. `--verify` fails where the books are missing',
    cmd: ['bun', 'tools/check-rules-fidelity.ts'],
    areas: REPO_INVARIANT,
    profiles: ['full'],
  },
  {
    id: 'page-anchors',
    guards:
      "every in-page `#` link on the built reference pages lands on an element; the build refuses a finding too. Passes with a notice where no build is on disk (the app's own in-page links are held by its landing pages' tests)",
    fix: 'give the target the id the link names, or point the link at an id its page has; `bun run build`, then `bun tools/check-page-anchors.ts` reruns it',
    cmd: ['bun', 'tools/check-page-anchors.ts'],
    areas: ['code'],
    profiles: ['full'],
  },
  docDrift({
    // The kit's checks (paths, scripts, fixes, links, size), then this repo's own (tools/docRules.ts).
    docs: LIVE_DOCS,
    floor: 13,
    paths: { imports: ['astro'] },
    registry: () => CHECKS,
    size: {
      claudeMd: CLAUDE_MD_BUDGET,
      rules: RULE_BUDGET,
      overBudget: DOC_OVER_BUDGET,
      collapsed: COLLAPSED_DOCS,
      guides: ['apps/web/src/routes', 'apps/web/src/components'],
    },
    extra: DOC_RULES,
    guards:
      'cited paths, bun scripts and markdown links exist; no agent doc repeats a retired claim; each ADR once in ARCHITECTURE.md and named in the entry of any ADR it amends; ARCHITECTURE.md entries are a headline plus at most two lines; each Area carries a slug anchor and is cited by it, never by number; doc size budgets and session loads; no code comment narrates history',
    areas: REPO_INVARIANT,
    profiles: ALL,
  }),
  {
    id: 'canon',
    guards:
      'every law in docs/design-system (ruleset §, K, E, N, C, R) names the gate or test that holds it, and each named gate exists',
    fix: "name the law's gate in CANON (packages/gates/lib/canon.ts), or cut the law; `bun tools/check-canon.ts --list` prints the map",
    cmd: ['bun', 'tools/check-canon.ts'],
    areas: REPO_INVARIANT,
    profiles: ALL,
  },
  observability({
    module: 'apps/web/src/lib/observability.ts',
    // The static pages' islands and the app: each must CALL the init.
    entries: ['apps/web/src/runtime/islands.client.ts', 'apps/web/src/main.tsx'],
    worker: 'apps/web/src/worker/routes.ts',
    // The CSP Workers Static Assets serves, with Cloudflare Web Analytics' origins. A Worker's
    // own Issues settings are the `workers` check's (tools/check-workers.ts).
    headers: 'apps/web/public/_headers',
    areas: REPO_INVARIANT,
    profiles: ALL,
  }),
  {
    id: 'workers',
    guards:
      'the Workers share one shape: src/worker/index.ts, one script set, Env types, equal shared wrangler keys, Workers Logs + Issues + source maps on',
    fix: 'make the app match the others (tools/check-workers.ts names each rule); a new Worker joins WORKERS there',
    cmd: ['bun', 'tools/check-workers.ts'],
    areas: ['code'],
    profiles: ALL,
  },
  {
    id: 'rules-home',
    guards:
      'no rules- or model-named module sits in a product folder (apps/web/src/components/, build/, play/), and build/ and play/ export no numeric constant',
    fix: 'move a rule (or its number) to a rules home, or name a view-model `<name>.model.ts`',
    cmd: ['bun', 'tools/check-rules-home.ts'],
    areas: ['code'],
    profiles: ALL,
  },
  testLayout({
    // ~65% of today's count (1,038 test files): a catastrophe floor.
    floor: 350,
    // `--parallel=N --no-isolate` measured faster than serial; bare `--parallel` (it implies
    // `--isolate`) slower. The root `bun run test` runs CI's gate itself (run-coverage.ts).
    script: 'bun test --parallel=4 --no-isolate',
    fix: "git mv the test into a __tests__/ beside its subject (deepen its relative paths); set the workspace's test script to testLayout's script in gates.config.ts",
    areas: ['code'],
    profiles: ALL,
  }),
  migrations({
    dir: 'apps/web/migrations',
    fix: 'put the change in a new, higher-numbered migration; a drop or rename ships once no deployed Worker reads it (docs/ARCHITECTURE.md#deploy)',
    areas: ['code'],
    profiles: ALL,
  }),
  fileSize({
    max: 600,
    // Files over 600 lines when the gate landed, each held at that size: lower an entry when its
    // file shrinks, delete it once within 600. Never raise one, never add one: split the file.
    overBudget: {
      'apps/discord-bot/src/gameCards.ts': 653,
      'apps/web/src/build/npc/CrewBoard.tsx': 617,
      'apps/web/src/lib/rules/creation.ts': 713,
      'packages/gates/lib/statFidelity.ts': 780,
      'packages/gates/rules/stylingOwnership.ts': 610,
      'tools/check-rules-fidelity.ts': 992,
    },
    // ~65% of the 978 files scanned when the gate landed: a catastrophe floor.
    floor: 630,
    fix: 'split the file into modules; lower its overBudget entry in gates.config.ts when it shrinks, delete it once within 600 lines; never raise or add one',
    areas: ['code'],
    profiles: ALL,
  }),
  workflows({
    // `CI Success` (`quality-checks`) is ci.yml's one required status check; the `main` ruleset
    // (tools/mainRuleset.ts) must require it, and every other gate it waits on needs its workflow.
    aggregator: {
      job: 'quality-checks',
      ruleset: {
        name: MAIN_RULESET.name,
        requires: [...MAIN_RULESET.requiredChecks, ...MAIN_RULESET.codeScanning.map((t) => t.tool)],
        workflows: {
          'PR title is a conventional commit': '.github/workflows/pr-title.yml',
          'review / Review': '.github/workflows/shared.yml',
          'audit / Audit': '.github/workflows/shared.yml',
          CodeQL: '.github/workflows/codeql.yml',
        },
        declaredIn: 'tools/mainRuleset.ts',
      },
    },
    extra: [{ id: 'path-filters', label: 'path filters', run: checkPathFilters }],
    pinning: { floor: 5 },
    // The tools workspace's dependencies must not widen what a `bunx` call may resolve locally.
    excludeWorkspaces: ['tools', 'tools/astro-check'],
    secretsEnv: {
      environments: ENVIRONMENTS,
      retired: RETIRED_SECRETS,
      retiredWhy:
        'a deploy credential that lives in the kith-town-ci 1Password Environment (ADR-033 §4): GitHub holds no copy. Deploy through deploy.yml',
      sentinel: SECRET_SENTINEL,
      declaredIn: 'tools/environments.ts',
    },
    guards: 'CI aggregate gate, path filters, bunx pinning, production-secret env',
    fix: 'each message names the file and the fix',
    // Reads only .github/ and the manifests, all of them `code`.
    areas: ['code'],
    profiles: ALL,
  }),
  {
    id: 'styling',
    guards:
      'every rule set but copy: design and chrome tokens, styling ownership, the stylesheet entry, the su- class prefix, no tech-level header ground, entity nesting (N2, N3, N5), chrome laws (K1, K9), select mode (R15), control laws (K11, K10)',
    fix: "follow the rule's printed fix; `bun tools/check-rule-sets.ts --only=<set> --report` lists every finding",
    cmd: ['bun', 'tools/check-rule-sets.ts', '--group=styling'],
    profiles: ALL,
  },
  {
    id: 'copy',
    guards:
      'copy capitalises the game terms keywords.json and the dataset capitalise; no TL, prose Heat Cap or off-spelling of the product; every word the app draws is in the message catalogue',
    fix: 'write the spelling the finding names; `--report` lists every finding; a string moves into apps/web/src/messages/',
    cmd: ['bun', 'tools/check-rule-sets.ts', '--group=copy'],
    areas: ['code'],
    profiles: ALL,
  },
  {
    id: 'audit',
    guards: 'no advisory, at any severity, in the dependency tree',
    fix: 'upgrade or override the vulnerable package (docs/ARCHITECTURE.md#audit)',
    // The root `audit` script, which e2e-nightly.yml's `audit` job also runs:
    // one command, one suppression list (docs/ARCHITECTURE.md#audit).
    cmd: ['bun', 'run', 'audit'],
    // A PR that moves neither bun.lock nor a manifest cannot change the tree;
    // the nightly run catches a new advisory against the unchanged one.
    areas: ['deps'],
    profiles: ['full', 'ci'],
  },
  {
    id: 'activity-mappings',
    guards:
      "the Discord Activity's checked-in URL Mappings are well formed and map only this site's hosts, never a preview build",
    fix: 'fix apps/web/src/activity/mappings.ts, and the portal with it; `bun tools/check-activity-mappings.ts` reruns it',
    cmd: ['bun', 'tools/check-activity-mappings.ts'],
    areas: ['code'],
    profiles: ALL,
  },
  {
    id: 'activity-mappings-live',
    guards:
      "the Discord portal's URL Mappings still match the checked-in list: each probe through the Activity's proxy answers what its target answers",
    fix: 'make the portal match apps/web/src/activity/mappings.ts (the failure prints its address); `bun tools/check-activity-mappings.ts --live` reruns it',
    cmd: ['bun', 'tools/check-activity-mappings.ts', '--live'],
    areas: ['code'],
    profiles: ['nightly'],
  },
  {
    id: 'test-order',
    guards:
      "each workspace's test files in one non-isolated process, path order then reversed: no test passes only because of what an earlier file left behind",
    fix: 'reset the state the leaking file leaves (afterEach/afterAll, mock.restore, a fresh instance); `bun tools/check-test-order.ts <workspace>` reruns one',
    cmd: ['bun', 'tools/check-test-order.ts'],
    areas: ['code'],
    profiles: ['nightly'],
  },
  {
    id: 'actionlint',
    guards: 'actionlint + zizmor over .github/ (pinned, hash-verified binaries)',
    fix: "fix the finding; zizmor's config is .github/zizmor.yml",
    cmd: ['tools/lint-workflows.sh'],
    // Reads only .github/ (workflows, actions and its two config files), all `code`.
    areas: ['code'],
    profiles: ['full', 'ci'],
  },
]


export default defineGates({
  profiles: ['full', 'fast', 'pre-push', 'ci', 'nightly'],
  areas: ['code', 'docs', 'deps'],
  prepare: {
    // The reference package's bin, linked into tools/ (that workspace declares the package).
    cmd: ['tools/node_modules/.bin/ref-generate'],
    does: 'bring the reference package\'s generated files current (lib/generated/ and schemas/)',
  },
  checks: CHECKS,
})
