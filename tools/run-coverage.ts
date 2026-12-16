/**
 * The CI test gate: every workspace's suite under `bun test --coverage`, run
 * concurrently, each workspace held to a line-coverage floor.
 *
 * The floor applies to the workspace's line-weighted total, LH / LF summed over
 * its lcov (workspace bunfigs ignore `../**`, so the lcov holds only that
 * workspace's files). Bun's `coverageThreshold` cannot express a total: Bun 1.4
 * applies it to every file on its own, and plenty of well-tested workspaces
 * carry individual files far below their total.
 *
 * Workspaces run side by side, but each Bun process stays serial: a parallel
 * (`--parallel`) Bun coverage run counts lines differently. A workspace in
 * `SHARDS` instead splits its test files across that many serial processes, run
 * at once, and merges their lcov (`lib/lcov.ts`) back to what one serial run
 * reports, line for line; the floor applies to the merge. Output is buffered per job and printed whole, so every failure
 * reads under its workspace's name.
 */

import { $ } from 'bun'
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { functionRanges } from 'gates/lib/functionRanges'
import { mergeLcov } from 'gates/lib/lcov'
import { assertCoversWorkspaces } from 'gates/lib/workspaceCoverage'

/**
 * Minimum line coverage per workspace, in percent. Raise a floor to lock in a
 * gain; lowering one is a decision to state in the PR, not a way to go green.
 */
const FLOORS: Readonly<Record<string, number>> = {
  'packages/salvageunion-reference': 96.5,
  'apps/web': 97.9,
  'apps/discord-bot': 96.5,
  'packages/game-domain': 97,
  'packages/gates': 99.3,
  tools: 99,
}

/**
 * Serial coverage processes per workspace, for the suites long enough to be the
 * CI critical path. Any workspace left out runs as one process.
 */
const SHARDS: Readonly<Record<string, number>> = {
  'apps/web': 3,
}

/** One instrumented run, the same in every workspace, so no manifest repeats it. */
const coverageArgs = (dir: string) => [
  '--coverage',
  '--coverage-reporter=text',
  '--coverage-reporter=lcov',
  `--coverage-dir=${dir}`,
]

/** The files `bun test` finds on its own (its default name patterns). */
const TEST_FILES = new Bun.Glob('**/*{.test,_test,.spec,_spec}.{js,jsx,ts,tsx,mjs,cjs,mts,cts}')

/**
 * A workspace's test files dealt round-robin, in path order, into `count`
 * groups, as `./`-relative paths so `bun test` reads them as files rather than
 * name filters. The deal is fixed because the suite is not order-free: some
 * files leave state that changes what a later file executes, so a different
 * grouping can cover different lines. This one was checked line for line
 * against a single serial run (the PR that introduced it shows the diff);
 * re-check before changing it or a shard count.
 */
export function shardTestFiles(cwd: string, count: number): string[][] {
  const files = [...TEST_FILES.scanSync({ cwd })]
    .filter(
      (path) => !path.split('/').some((part) => part === 'node_modules' || part.startsWith('.'))
    )
    .sort()
  return Array.from({ length: count }, (_, shard) =>
    files.filter((_, i) => i % count === shard).map((path) => `./${path}`)
  )
}

/** Line coverage from lcov text, or undefined when it records no lines. */
function lineCoverage(lcov: string): number | undefined {
  let found = 0
  let hit = 0
  for (const [, kind, count] of lcov.matchAll(/^L([FH]):(\d+)$/gm)) {
    if (kind === 'F') found += Number(count)
    else hit += Number(count)
  }
  return found > 0 ? (hit / found) * 100 : undefined
}

/** A file's text, or undefined when there is none: one read, no separate existence check. */
function readIfPresent(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf-8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

type Result = { name: string; ok: boolean; verdict: string; output: string; failed: string[] }

/** A line of a run's output that says what failed: a failed test, a count that is not zero, an error outside any test. */
const FAILURE_LINE = /^\(fail\)|^\s*[1-9]\d* (?:fail|errors?)\b|nhandled/

/**
 * What a failed run said went wrong, for the end of the log, where a reader
 * (and a log's tail) finds it: its failure lines, else its last lines that are
 * not the coverage table's.
 */
export function failureLines(output: string): string[] {
  const lines = output.split('\n').map((line) => line.trimEnd())
  const named = lines.filter((line) => FAILURE_LINE.test(line))
  if (named.length > 0) return named
  return lines.filter((line) => line !== '' && !line.includes(' | ')).slice(-20)
}

/** Where a job runs, and the `bun` it runs (a stub, in the script's tests). */
export type JobOptions = { root: string; shards?: number; bun?: readonly string[] }

/** One workspace's coverage run (or its shards, merged) against its floor. */
export async function runJob(name: string, floor: number, options: JobOptions): Promise<Result> {
  const { root, shards: shardCount = 1, bun = ['bun'] } = options
  const cwd = join(root, name)
  const coverage = 'coverage'
  // A stale lcov from an earlier run must not stand in for this one.
  rmSync(join(cwd, coverage), { recursive: true, force: true })
  const started = performance.now()
  const runs =
    shardCount === 1
      ? [$`${bun} test ${coverageArgs(coverage)} 2>&1`.cwd(cwd).nothrow().quiet()]
      : shardTestFiles(cwd, shardCount).map((files, i) =>
          $`${bun} test ${coverageArgs(`${coverage}/shard-${i + 1}`)} ${files} 2>&1`
            .cwd(cwd)
            .nothrow()
            .quiet()
        )
  const outputs = await Promise.all(runs)
  const took = `${((performance.now() - started) / 1000).toFixed(1)} s`
  const broken = outputs.find((run) => run.exitCode !== 0)
  const stdout =
    shardCount === 1
      ? (outputs[0]?.stdout.toString() ?? '')
      : outputs
          .map((run, i) => `── shard ${i + 1}/${shardCount} ──\n${run.stdout.toString().trimEnd()}`)
          .join('\n')
  let ok = broken === undefined
  let verdict = broken
    ? `TESTS FAILED (exit ${broken.exitCode}) in ${took}`
    : `tests passed in ${took}${shardCount > 1 ? ` (${shardCount} shards)` : ''}`
  if (ok && shardCount > 1) {
    const reports = outputs.map((_, i) => join(cwd, coverage, `shard-${i + 1}`, 'lcov.info'))
    if (reports.every((path) => existsSync(path))) {
      const merged = mergeLcov(
        reports.map((path) => readFileSync(path, 'utf-8')),
        (source) => functionRanges(join(cwd, source))
      )
      writeFileSync(join(cwd, coverage, 'lcov.info'), merged)
    }
  }
  const lcovPath = join(cwd, coverage, 'lcov.info')
  const lcov = ok ? readIfPresent(lcovPath) : undefined
  if (ok) {
    const pct = lcov === undefined ? undefined : lineCoverage(lcov)
    ok = pct !== undefined && pct >= floor
    verdict =
      pct === undefined
        ? `NO COVERAGE: tests passed in ${took} but coverage/lcov.info holds no lines`
        : `${pct.toFixed(2)}% of lines, floor ${floor}%${ok ? '' : ' (BELOW FLOOR)'}, ${verdict}`
  }
  const failed = outputs
    .filter((run) => run.exitCode !== 0)
    .flatMap((run) => failureLines(run.stdout.toString()))
  return {
    name,
    ok,
    verdict,
    output: `\n━━━━ ${name}: ${verdict} ━━━━\n${stdout.trimEnd()}`,
    failed,
  }
}

/** What `main` runs and where it reports; the defaults are the repo's and CI's. */
export type CoverageOptions = {
  floors?: Readonly<Record<string, number>>
  shards?: Readonly<Record<string, number>>
  root?: string
  bun?: readonly string[]
  /** Fails when a workspace has no floor (every workspace must be gated). */
  coversWorkspaces?: (names: string[]) => void
  /** GitHub's job summary file, when set. */
  summaryPath?: string
  log?: (text: string) => void
}

/** Every workspace's suite against its floor; returns the exit code. */
export async function main({
  floors = FLOORS,
  shards = SHARDS,
  root = join(import.meta.dir, '..'),
  bun,
  coversWorkspaces = (names) => assertCoversWorkspaces('coverage floors', names),
  summaryPath = process.env.GITHUB_STEP_SUMMARY,
  log = console.log,
}: CoverageOptions = {}): Promise<number> {
  coversWorkspaces(Object.keys(floors))
  const results = await Promise.all(
    Object.entries(floors).map(async ([name, floor]) => {
      const result = await runJob(name, floor, { root, shards: shards[name], bun })
      log(result.output)
      return result
    })
  )
  for (const r of results) {
    if (r.failed.length > 0) log(`\n${r.name}, what failed:\n${r.failed.join('\n')}`)
  }
  const width = Math.max(...results.map((r) => r.name.length))
  const summary = results.map((r) => `${r.ok ? '✓' : '✗'} ${r.name.padEnd(width)}  ${r.verdict}`)
  log(`\n${summary.join('\n')}`)
  if (summaryPath) {
    const block = `## Tests and coverage\n\n\`\`\`\n${summary.join('\n')}\n\`\`\`\n`
    appendFileSync(summaryPath, block)
  }
  return results.some((r) => !r.ok) ? 1 : 0
}

if (import.meta.main) process.exit(await main())
