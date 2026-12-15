#!/usr/bin/env bun
/**
 * Workflow invariants — `bun run check workflows`.
 *
 * Four properties of `.github/` that no linter holds, checked from one parse
 * of every workflow and composite action, with `Bun.YAML.parse`: a hand-written
 * YAML state machine can be fooled by a `run: |` body shaped like YAML; a real
 * parse cannot be. What actionlint and zizmor (`bun run check actionlint`) do
 * hold — syntax, expressions, action SHA pins — is theirs, and the Bun version
 * is jrvs-works/ci's setup-bun's (it reads `packageManager`).
 *
 *   aggregator    `CI Success` (`quality-checks` in ci.yml) `needs:` every job
 *                 in ci.yml. It is ci.yml's one required status check, and it
 *                 can only fail on a job it needs — a job missing from that
 *                 list still runs, still goes red, and cannot block a merge.
 *                 The `main` ruleset declared in tools/environments.ts must
 *                 require it, and every other gate that ruleset waits on must
 *                 have its workflow on disk.
 *   path-filters  every `workspace:*` dependency of an app is covered by the
 *                 ci.yml filter group gating that app's build job. `CI Success`
 *                 treats a skipped job as a pass, so an uncovered dependency
 *                 merges with its build never having run. The root
 *                 `package.json` reaches every `*shared` group through the
 *                 `manifest` step's output, and a `file:` override's
 *                 directory is in the `shared` group.
 *   pinning       every `bunx`/`npx` tool with no manifest entry carries an
 *                 exact version: it runs in jobs holding deploy credentials.
 *                 zizmor's `unpinned-uses` covers action SHAs only.
 *   secrets-env   no job reads a deploy credential from GitHub: they live in
 *                 the kith-town-ci 1Password Environment (`RETIRED_SECRETS` in
 *                 `tools/environments.ts`, ADR-033 §4), so a GitHub copy is
 *                 only a leak. Every job that
 *                 reads an Environment secret declared there declares an
 *                 Environment holding it, and every Environment a job names is
 *                 declared there. The nightly repository-secret sentinel maps
 *                 every one of those names from outside every Environment, so
 *                 a value it can read proves a copy exists.
 *                 zizmor's `secrets-outside-env` runs only under
 *                 `--persona=auditor`, which `lint-workflows.sh` does not use.
 *
 * Every check refuses to pass by absence: a parse that found no jobs, no
 * filter groups or no workflow files is a failure, not a clean result.
 *
 * Usage:
 *   bun tools/check-workflows.ts                       # all four
 *   bun tools/check-workflows.ts --only=secrets-env    # one (comma-separate for more)
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { WorkflowFile, Yaml } from 'gates/lib/workflowYaml'
import { executable, isObject, needsOf, stepsOf } from 'gates/lib/workflowYaml'
import { readManifests } from 'gates/lib/workspaceGraph'
import { ENVIRONMENTS, RETIRED_SECRETS, SECRET_SENTINEL } from './environments'
import { MAIN_RULESET } from './mainRuleset'
import { checkPathFilters } from './workflowPathFilters'

export type { WorkflowFile }
export { checkPathFilters }

type Manifest = {
  name?: string
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  overrides?: Record<string, unknown>
}

export type WorkflowContext = {
  /** Workflows AND composite actions, repo-relative paths. */
  files: WorkflowFile[]
  /** `package.json` path (repo-relative) -> manifest. Root is `package.json`. */
  manifests: Map<string, Manifest>
  /** Package name -> the bins bun.lock records for it. */
  lockBins: Map<string, string[]>
  exists: (repoRelPath: string) => boolean
}

export type CheckResult = { ok: string; failures: string[] }

export type WorkflowCheck = {
  id: string
  label: string
  run: (ctx: WorkflowContext) => CheckResult
}

// ─── shared helpers ─────────────────────────────────────────────────────────

const CI = '.github/workflows/ci.yml'

function file(ctx: WorkflowContext, path: string): Yaml | undefined {
  return ctx.files.find((f) => f.path === path)?.doc
}

const workflowsOnly = (ctx: WorkflowContext) =>
  ctx.files.filter((f) => f.path.startsWith('.github/workflows/'))

// ─── aggregator ─────────────────────────────────────────────────────────────

/**
 * The aggregate job's key — the required-status-check identity, not a fact
 * about the job graph. Renaming it means updating the `main` ruleset too.
 */
const AGGREGATOR = 'quality-checks'

/**
 * The workflow behind each gate the `main` ruleset (`MAIN_RULESET` in tools/environments.ts)
 * holds outside ci.yml: a required context `needs:` cannot reach, or a code-scanning tool.
 * Delete the workflow while the ruleset waits on it, and every PR waits for ever.
 */
const GATE_WORKFLOWS: Record<string, string> = {
  'PR title is a conventional commit': '.github/workflows/pr-title.yml',
  'review / Review': '.github/workflows/shared.yml',
  'audit / Audit': '.github/workflows/shared.yml',
  CodeQL: '.github/workflows/codeql.yml',
}

/** Jobs deliberately left out of the gate, each with a reason. Empty, and the bar is high. */
const UNGATED_BY_DESIGN: Record<string, string> = {}

export function checkAggregator(
  ctx: WorkflowContext,
  exempt: Record<string, string> = UNGATED_BY_DESIGN,
  ruleset: typeof MAIN_RULESET = MAIN_RULESET
): CheckResult {
  const doc = file(ctx, CI)
  if (!doc) return { ok: '', failures: [`${CI} is missing`] }
  const jobs = isObject(doc.jobs) ? Object.keys(doc.jobs) : []
  if (jobs.length === 0) return { ok: '', failures: [`${CI} has no jobs`] }
  if (!isObject(doc.jobs) || !jobs.includes(AGGREGATOR)) {
    return {
      ok: '',
      failures: [
        `${CI} has no \`${AGGREGATOR}\` job. If the aggregate gate was renamed, update ` +
          'AGGREGATOR here AND the `main` branch ruleset — they are the same fact.',
      ],
    }
  }
  const needs = new Set(needsOf(doc.jobs[AGGREGATOR]))
  if (needs.size === 0) {
    return {
      ok: '',
      failures: [`\`${AGGREGATOR}\` has an empty \`needs:\` — the required check gates nothing.`],
    }
  }
  const failures: string[] = []
  for (const job of jobs) {
    if (job === AGGREGATOR || needs.has(job) || job in exempt) continue
    failures.push(
      `job \`${job}\` is NOT in \`${AGGREGATOR}.needs\` — it can never fail the required check. ` +
        `Add it to ${CI} → ${AGGREGATOR} → needs.`
    )
  }
  for (const name of needs) {
    if (!jobs.includes(name))
      failures.push(`\`${AGGREGATOR}.needs\` lists \`${name}\`, which is not a job.`)
  }
  for (const job of Object.keys(exempt)) {
    if (needs.has(job))
      failures.push(`\`${job}\` is exempted as ungated but IS gated — drop the exemption.`)
  }
  const gate = doc.jobs[AGGREGATOR]
  const gateName = isObject(gate) && typeof gate.name === 'string' ? gate.name : AGGREGATOR
  if (!ruleset.requiredChecks.includes(gateName)) {
    failures.push(
      `the \`${ruleset.name}\` ruleset in tools/environments.ts does not require \`${gateName}\` — ` +
        'the aggregate gate would block nothing.'
    )
  }
  const others = [
    ...ruleset.requiredChecks.filter((c) => c !== gateName),
    ...ruleset.codeScanning.map((t) => t.tool),
  ]
  for (const other of others) {
    const workflow = GATE_WORKFLOWS[other]
    if (!workflow) {
      failures.push(
        `the \`${ruleset.name}\` ruleset waits on \`${other}\`, which no workflow is known to ` +
          'produce — add it to GATE_WORKFLOWS in tools/check-workflows.ts.'
      )
    } else if (!ctx.exists(workflow)) {
      failures.push(
        `${workflow} is missing, but the \`${ruleset.name}\` ruleset still waits on \`${other}\`. ` +
          'Restore it, or drop the gate from MAIN_RULESET in the change that removes it from the ruleset.'
      )
    }
  }
  return {
    ok: `\`${AGGREGATOR}\` gates all ${jobs.length - 1} jobs in ${CI} (the ruleset also waits on: ${others.join(', ')})`,
    failures,
  }
}

// ─── pinning ────────────────────────────────────────────────────────────────

/**
 * Tools `bunx` resolves from the lockfile: EXACT dependency names of every
 * manifest, and the bins bun.lock records for them (`bunx playwright` runs
 * `@playwright/test`'s bin). Not the unscoped half of scoped names — that once
 * exempted `auth`, `core`, `test` and 22 other real npm packages nobody had
 * declared.
 */
function locallyResolved(ctx: WorkflowContext): Set<string> {
  const names = new Set<string>()
  for (const pkg of ctx.manifests.values()) {
    for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
      names.add(name)
      for (const bin of ctx.lockBins.get(name) ?? []) names.add(bin)
    }
  }
  return names
}

/** `bunx tool`, `npx tool` and `bun x tool` calls in one script. */
export function runnerCalls(script: string): { runner: string; tool: string }[] {
  const out: { runner: string; tool: string }[] = []
  for (const line of executable(script).split('\n')) {
    for (const m of line.matchAll(/\b(bunx|npx|bun\s+x)\s+(?:--[\w-]+\s+)*([@\w./-]+)/g)) {
      if (m[1] && m[2]) out.push({ runner: m[1].replace(/\s+/, ' '), tool: m[2] })
    }
  }
  return out
}

/** `tool@4.108.0` is pinned; `tool`, `tool@latest` and `tool@4` are not. */
export function toolIsPinned(tool: string): boolean {
  const at = tool.lastIndexOf('@')
  return at > 0 && /^\d+\.\d+\.\d+/.test(tool.slice(at + 1))
}

const toolName = (tool: string) => {
  const at = tool.lastIndexOf('@')
  return at > 0 ? tool.slice(0, at) : tool
}

/** Every string a step can execute: `run`, and every `with:` input. */
function executableStrings(step: Yaml): string[] {
  const out: string[] = []
  if (typeof step.run === 'string') out.push(step.run)
  if (isObject(step.with)) {
    for (const v of Object.values(step.with)) if (typeof v === 'string') out.push(v)
  }
  return out
}

export function checkPinning(ctx: WorkflowContext): CheckResult {
  const failures: string[] = []
  const local = locallyResolved(ctx)
  let tools = 0
  if (ctx.files.length < 5) {
    failures.push(`only ${ctx.files.length} workflow file(s) scanned — expected at least 5.`)
  }
  for (const f of ctx.files) {
    for (const { where, step } of stepsOf(f)) {
      for (const script of executableStrings(step)) {
        for (const { runner, tool } of runnerCalls(script)) {
          if (local.has(toolName(tool))) continue
          tools++
          if (!toolIsPinned(tool)) {
            failures.push(
              `${f.path} ${where}: \`${runner} ${tool}\` has no manifest entry and no exact ` +
                'version — it resolves whatever npm published last. Write `tool@X.Y.Z`, or add ' +
                'the tool to a manifest so the lockfile pins it.'
            )
          }
        }
      }
    }
  }
  return {
    ok: `${tools} one-off runner call(s) version-pinned across ${ctx.files.length} file(s)`,
    failures,
  }
}

// ─── secrets-env ────────────────────────────────────────────────────────────

export type SecretsDeclaration = {
  environments: typeof ENVIRONMENTS
  /** Secret names no job may read: they live outside GitHub. */
  retired: readonly string[]
  /** The one job that maps Environment secrets with NO environment; null skips it (tests). */
  sentinel: { file: string; job: string } | null
}

const DECLARED: SecretsDeclaration = {
  environments: ENVIRONMENTS,
  retired: RETIRED_SECRETS,
  sentinel: SECRET_SENTINEL,
}

/** `environment: production` and `environment: { name: production }` both count. */
function environmentOf(job: Yaml): string | undefined {
  const env = job.environment
  if (typeof env === 'string') return env
  return isObject(env) && typeof env.name === 'string' ? env.name : undefined
}

/**
 * Every job that reads an Environment secret declares that Environment, and
 * every Environment a job names is declared in `tools/environments.ts`.
 *
 * Each Environment admits only its declared branches, and its secrets are
 * stored there rather than at repository level. A job outside it cannot read
 * them, so an edited copy of a workflow dispatched from a branch never holds a
 * production credential — and a job that forgets the declaration reads an empty
 * string on `main` too, which this names before a deploy finds it. That the
 * live settings match the declaration is `tools/environments.ts`, run nightly.
 *
 * One job is exempt and must stay outside every Environment: the nightly
 * sentinel maps the secrets with no Environment so that any value it can read
 * proves a repository-level copy exists.
 */
export function checkSecretsEnv(
  ctx: WorkflowContext,
  decl: SecretsDeclaration = DECLARED
): CheckResult {
  const failures: string[] = []
  const workflows = new Set<string>()
  // A name may live in more than one Environment; a job inside any of them
  // may read it.
  const owner = new Map<string, string[]>()
  for (const e of decl.environments) {
    for (const s of e.secrets) owner.set(s, [...(owner.get(s) ?? []), e.name])
  }
  const declaredEnvs = new Set(decl.environments.map((e) => e.name))
  const watched = [...owner.keys(), ...decl.retired]
  const secretRef = new RegExp(`\\$\\{\\{\\s*secrets\\.(${watched.join('|')})\\b`, 'g')
  let readers = 0
  let sentinelSeen = false
  for (const f of workflowsOnly(ctx)) {
    const jobs = isObject(f.doc.jobs) ? f.doc.jobs : {}
    for (const [id, job] of Object.entries(jobs)) {
      if (!isObject(job)) continue
      const env = environmentOf(job)
      if (env !== undefined && !declaredEnvs.has(env)) {
        failures.push(
          `${f.path} job \`${id}\` names environment \`${env}\`, which tools/environments.ts does not ` +
            'declare — declare it there (branches and secrets), then `bun tools/environments.ts --apply`.'
        )
      }
      const names = watched.length
        ? [...new Set([...JSON.stringify(job).matchAll(secretRef)].map((m) => m[1] as string))]
        : []
      if (decl.sentinel && f.path === decl.sentinel.file && id === decl.sentinel.job) {
        sentinelSeen = true
        const missing = watched.filter((s) => !names.includes(s))
        if (env !== undefined) {
          failures.push(
            `${f.path} job \`${id}\` is the repository-secret sentinel and must declare no environment — ` +
              'inside one it reads the Environment copy and proves nothing.'
          )
        }
        if (missing.length) {
          failures.push(
            `${f.path} job \`${id}\` (the sentinel) does not map secrets.${missing.join(', secrets.')} — ` +
              'a repository-level copy of those would go unnoticed.'
          )
        }
        continue
      }
      for (const name of names.filter((n) => decl.retired.includes(n))) {
        failures.push(
          `${f.path} job \`${id}\` reads secrets.${name}, a deploy credential that lives in ` +
            'the kith-town-ci 1Password Environment (ADR-033 §4) — GitHub holds no copy. Deploy through deploy.yml.'
        )
      }
      const owned = names.filter((n) => owner.has(n))
      if (owned.length === 0) continue
      readers++
      workflows.add(f.path)
      for (const name of owned) {
        const want = owner.get(name) ?? []
        if (env !== undefined && want.includes(env)) continue
        const admits = want
          .map((w) => `${w} (${decl.environments.find((e) => e.name === w)?.branches.join(', ')})`)
          .join(' or ')
        failures.push(
          `${f.path} job \`${id}\` reads secrets.${name} without \`environment: ${want.join('` or `')}\` — ` +
            `the secret lives only in ${admits}. Add the Environment under its \`runs-on:\`.`
        )
      }
    }
  }
  if (owner.size > 0 && readers === 0) {
    failures.push(
      `no job reads ${[...owner.keys()].join(', ') || 'a declared Environment secret'} — this would pass by ` +
        'doing nothing. If the secrets were renamed, update tools/environments.ts.'
    )
  }
  if (decl.sentinel && !sentinelSeen) {
    failures.push(
      `the repository-secret sentinel (${decl.sentinel.file} job \`${decl.sentinel.job}\`) is missing — ` +
        'restore it or update SECRET_SENTINEL in tools/environments.ts.'
    )
  }
  return {
    ok:
      `${readers} job(s) in ${workflows.size} workflow(s) read an Environment secret inside its ` +
      `declared Environment${decl.sentinel ? '; the sentinel stays outside' : ''}`,
    failures,
  }
}

// ─── runner ─────────────────────────────────────────────────────────────────

export const WORKFLOW_CHECKS: readonly WorkflowCheck[] = [
  { id: 'aggregator', label: 'CI aggregate gate', run: (ctx) => checkAggregator(ctx) },
  { id: 'path-filters', label: 'path filters', run: checkPathFilters },
  { id: 'pinning', label: 'runner pinning', run: checkPinning },
  { id: 'secrets-env', label: 'Environment secrets', run: (ctx) => checkSecretsEnv(ctx) },
]

/** Read the real repo into a context. */
export function loadContext(root: string): WorkflowContext {
  const files: WorkflowFile[] = []
  const parse = (path: string) => {
    const doc = Bun.YAML.parse(readFileSync(join(root, path), 'utf8'))
    files.push({ path, doc: isObject(doc) ? doc : {} })
  }
  const wfDir = join(root, '.github/workflows')
  if (existsSync(wfDir)) {
    for (const name of readdirSync(wfDir).sort()) {
      if (/\.ya?ml$/.test(name)) parse(`.github/workflows/${name}`)
    }
  }
  const actionsDir = join(root, '.github/actions')
  if (existsSync(actionsDir)) {
    for (const entry of readdirSync(actionsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      for (const name of ['action.yml', 'action.yaml']) {
        if (existsSync(join(actionsDir, entry.name, name)))
          parse(`.github/actions/${entry.name}/${name}`)
      }
    }
  }
  const manifests = new Map<string, Manifest>()
  const readManifest = (path: string) => {
    if (existsSync(join(root, path))) {
      manifests.set(path, JSON.parse(readFileSync(join(root, path), 'utf8')) as Manifest)
    }
  }
  // The root and every apps/packages workspace, but NOT tools: its deps must
  // not widen what a `bunx` call may resolve locally.
  readManifest('package.json')
  for (const { dir, manifest } of readManifests(root)) {
    manifests.set(`${dir}/package.json`, manifest as Manifest)
  }
  // A top-level `packages` key is the package's own name; nested keys
  // (`parent/child`) are the copies one dependent resolved differently.
  const lockBins = new Map<string, string[]>()
  const lockPath = join(root, 'bun.lock')
  if (existsSync(lockPath)) {
    const lock = Bun.JSONC.parse(readFileSync(lockPath, 'utf8')) as {
      packages?: Record<string, [string, string, { bin?: Record<string, string> }?]>
    }
    for (const [key, [spec, , meta]] of Object.entries(lock.packages ?? {})) {
      if (spec.slice(0, spec.lastIndexOf('@')) === key && meta?.bin)
        lockBins.set(key, Object.keys(meta.bin))
    }
  }
  return {
    files,
    manifests,
    lockBins,
    exists: (path) => existsSync(join(root, path)),
  }
}

export function main(argv: string[], load = () => loadContext(join(import.meta.dir, '..'))) {
  const only = argv
    .find((a) => a.startsWith('--only='))
    ?.slice('--only='.length)
    .split(',')
  const unknown = (only ?? []).filter((id) => !WORKFLOW_CHECKS.some((c) => c.id === id))
  if (unknown.length > 0) {
    console.error(
      `✗ unknown check(s): ${unknown.join(', ')}. Known: ${WORKFLOW_CHECKS.map((c) => c.id).join(', ')}`
    )
    return 2
  }
  const ctx = load()
  let failed = false
  for (const check of WORKFLOW_CHECKS) {
    if (only && !only.includes(check.id)) continue
    const { ok, failures } = check.run(ctx)
    if (failures.length === 0) {
      console.log(`✓ ${check.label}: ${ok}`)
      continue
    }
    failed = true
    console.error(`✗ ${check.label}:`)
    for (const f of failures) console.error(`    • ${f}`)
  }
  return failed ? 1 : 0
}

if (import.meta.main) process.exit(main(process.argv.slice(2)))
