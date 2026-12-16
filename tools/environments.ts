#!/usr/bin/env bun
/**
 * GitHub Environments, declared once — `bun tools/environments.ts`.
 *
 * The declaration below is the one source for which Environments the repo has,
 * which branches each admits and which secrets it must hold. the `workflows` gate (gates.config.ts)
 * (`secrets-env`) reads it statically on every PR; this script compares it
 * against the live repository settings and, with `--apply`, makes the settings
 * that are safe to automate match it.
 *
 * ## Why it exists
 *
 * Every job that reads a deploy secret declares `environment: production`, and
 * the static gate checks that, on the premise that the secrets live only in an
 * Environment restricted to `main`. The gate can only read YAML: on 2026-10-07
 * `production` existed with no branch policy and no secrets, all four deploy
 * secrets were repository-wide (readable by a workflow copy dispatched from any
 * branch), and the gate was green. Settings changed by hand drift silently;
 * this makes the drift red. Since deploys moved to the shared Deploy (ADR-033
 * §4) the deploy credentials live in 1Password, and the same checks keep any
 * GitHub copy of them red (`RETIRED_SECRETS`).
 *
 * ## What it checks
 *
 *   - every declared Environment exists, with a custom deployment branch
 *     policy admitting exactly its declared branches, and exactly its declared
 *     required reviewers (none, unless declared);
 *   - no Environment exists that is not declared (a leftover from a retired
 *     host still shows up on deployments and in the Environments picker);
 *   - each declared secret name exists on its Environment;
 *   - no secret exists at repository level beyond `REPOSITORY_SECRETS` — a
 *     repo-level copy is readable outside the Environment, which is the whole
 *     hole;
 *   - with `--secrets-from-env`: none of the Environment secrets, nor any
 *     `RETIRED_SECRETS` deploy credential, is readable in this process (CI maps them into a job that has NO environment, so a
 *     non-empty value can only be a repository- or organisation-level copy);
 *   - the `main` branch ruleset carries exactly `MAIN_RULESET` (tools/mainRuleset.ts): its target,
 *     its bypass actors, its rule types, its required status contexts (strict,
 *     each from GitHub Actions) and its code-scanning gate. the `workflows` gate (gates.config.ts)
 *     (`aggregator`) reads the same declaration to know which workflows the
 *     ruleset waits on. The ruleset is owner-applied; `--apply` never edits it.
 *
 * Listing secret names needs a token with admin read on the repo: the owner's
 * `gh` has it, Actions' GITHUB_TOKEN does not. A check the token cannot make is
 * printed as not run, never passed silently (in Actions, as a warning
 * annotation too); the nightly job covers the repository-level half with
 * `--secrets-from-env` instead. `--require-all` makes a check not run a
 * failure: the nightly job passes it when it holds the owner's read-only
 * admin token (`SETTINGS_READ_TOKEN`, from 1Password), with which every check can run.
 *
 * `SETTINGS_READ_TOKEN` is the owner's fine-grained token on
 * kith-town/SalvageUnion-io only, with Read-only repository permissions and nothing else:
 * Metadata, Actions (Environments, branch policies, reviewers), Administration
 * (the ruleset's bypass actors), Environments and Secrets (secret names; the
 * API never returns a value). It lives in the kith-town-ci 1Password
 * Environment; the job that loads it stays outside every Environment.
 *
 * It never reads, prints or writes a secret value. `--apply` creates or updates
 * Environments, their branch policies and their required reviewers and nothing else: it prints the
 * `gh secret set` / `gh secret delete` / Environment delete commands for the
 * owner rather than running them.
 *
 * Usage:
 *   bun tools/environments.ts                      # compare live settings (exit 1 on drift)
 *   bun tools/environments.ts --apply              # create/update Environments + branch policies
 *   bun tools/environments.ts --secrets-from-env   # also fail on a secret readable outside its Environment
 *   bun tools/environments.ts --require-all        # a check this token cannot run is a failure
 */

import type { BypassActorSpec, CodeScanningSpec, RulesetSpec } from './mainRuleset'
import { ACTIONS_APP_ID, MAIN_RULESET } from './mainRuleset'

export const REPO = 'kith-town/SalvageUnion-io'

export type EnvironmentSpec = {
  name: string
  /** The only branches allowed to deploy to it (a custom deployment branch policy). */
  branches: readonly string[]
  /** Secret names it must hold. Values never live in the repo. */
  secrets: readonly string[]
  /**
   * GitHub logins that must approve every job naming the Environment before it
   * starts and can read a secret. Absent means none.
   */
  reviewers?: readonly string[]
}

export const ENVIRONMENTS: readonly EnvironmentSpec[] = [
  {
    // `gallery-pages.yml`: deploys the screenshot galleries to GitHub
    // Pages. A `workflow_run` job runs main's code, so the main-only policy
    // holds; it needs no secret (the job's own token deploys).
    name: 'github-pages',
    branches: ['main'],
    secrets: [],
  },
  {
    // `deploy.yml`'s `site` job on main (the shared Deploy from jrvs-works/ci,
    // ADR-033 §4). Its credentials come from 1Password, so it holds no secret.
    name: 'production',
    branches: ['main'],
    secrets: [],
  },
  {
    // `deploy.yml`'s `bot` job on main.
    name: 'su-discord-bot',
    branches: ['main'],
    secrets: [],
  },
  {
    // `deploy.yml`'s `site` job for a PR labelled `preview`. Any PR branch may
    // deploy a Preview, so it admits every branch. It holds no secret; the
    // Cloudflare token comes from 1Password, and only a same-repo PR that a
    // maintainer labelled gets it.
    name: 'preview',
    branches: ['**'],
    secrets: [],
  },
]

/**
 * The deploy credentials, which live in the kith-town-ci 1Password
 * Environment since deploys moved to the shared Deploy (ADR-033 §4, amended
 * 2026-12-11): the Cloudflare token, and the bot's Discord token (there
 * `SU_DISCORD_TOKEN`). GitHub holds no copy, so no job may read one
 * (`secrets-env`) and the nightly sentinel fails on any it can.
 */
export const RETIRED_SECRETS: readonly string[] = ['CLOUDFLARE_API_TOKEN', 'DISCORD_TOKEN']

/**
 * Secrets allowed at repository level, readable from any branch. Only a
 * credential that reaches no deploy belongs here: the 1Password service
 * account's token reads the kith-town-ci 1Password Environment (the read-only
 * `SETTINGS_READ_TOKEN`), loaded by `.github/scripts/op-env.sh` (the nightly) and the shared Deploy's `op-env`. Every deploy
 * secret stays in its Environment. No Claude token: reviews run on the owner's
 * machine and CI only checks their stamps (`shared.yml`).
 */
export const REPOSITORY_SECRETS: readonly string[] = ['OP_SERVICE_ACCOUNT_TOKEN']

/**
 * The one job that maps Environment secrets WITHOUT declaring the Environment,
 * so that a value it can read proves a repository-level copy exists.
 * `secrets-env` exempts it and requires it to stay outside every Environment.
 */
export const SECRET_SENTINEL = { file: '.github/workflows/e2e-nightly.yml', job: 'environments' }

/** What the live repository reports. `null` means the token could not read it. */
export type LiveEnvironment = {
  name: string
  /** `custom` = custom branch policies; `protected` = protected branches; `none` = any branch. */
  policy: 'custom' | 'protected' | 'none'
  branches: string[] | null
  secrets: string[] | null
  /** Logins of its required reviewers; null for an undeclared Environment. */
  reviewers: string[] | null
}

export type LiveState = {
  environments: LiveEnvironment[]
  repositorySecrets: string[] | null
  /** Secret names with a non-empty value in this process; null when not asked. */
  readableOutside: string[] | null
}

export type Verdict = { failures: string[]; notRun: string[]; ran: string[] }

const sorted = (xs: readonly string[]) => [...xs].sort()
const same = (a: readonly string[], b: readonly string[]) =>
  JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))

/** Pure comparison of the declaration against a live snapshot. */
export function compare(
  spec: readonly EnvironmentSpec[],
  allowedRepoSecrets: readonly string[],
  live: LiveState,
  retired: readonly string[] = []
): Verdict {
  const failures: string[] = []
  const notRun: string[] = []
  const ran: string[] = []
  const byName = new Map(live.environments.map((e) => [e.name, e]))

  if (spec.length === 0)
    failures.push('no Environment is declared — this would pass by doing nothing')

  for (const want of spec) {
    const have = byName.get(want.name)
    if (!have) {
      failures.push(
        `Environment \`${want.name}\` does not exist — run \`bun tools/environments.ts --apply\``
      )
      continue
    }
    if (have.policy !== 'custom') {
      failures.push(
        `Environment \`${want.name}\` admits ${have.policy === 'none' ? 'every branch' : 'every protected branch'}, ` +
          `not only ${want.branches.join(', ')} — run \`bun tools/environments.ts --apply\``
      )
    } else if (have.branches && !same(have.branches, want.branches)) {
      failures.push(
        `Environment \`${want.name}\` admits [${sorted(have.branches).join(', ')}], declared ` +
          `[${sorted(want.branches).join(', ')}] — run \`bun tools/environments.ts --apply\``
      )
    }
    ran.push(`${want.name}: branch policy`)

    const reviewers = want.reviewers ?? []
    if (have.reviewers !== null && !same(have.reviewers, reviewers)) {
      failures.push(
        `Environment \`${want.name}\` requires reviewers [${sorted(have.reviewers).join(', ')}], ` +
          `declared [${sorted(reviewers).join(', ')}] — run \`bun tools/environments.ts --apply\``
      )
    }
    ran.push(`${want.name}: required reviewers`)

    if (have.secrets === null) {
      notRun.push(`${want.name}: secret names (this token cannot list secrets)`)
    } else {
      ran.push(`${want.name}: secret names`)
      for (const name of want.secrets.filter((s) => !have.secrets?.includes(s))) {
        failures.push(
          `Environment \`${want.name}\` has no secret ${name} — ` +
            `\`gh secret set ${name} --env ${want.name} --repo ${REPO}\` (prompts for the value)`
        )
      }
      for (const name of have.secrets.filter((s) => !want.secrets.includes(s))) {
        failures.push(
          `Environment \`${want.name}\` holds undeclared secret ${name} — declare it in ` +
            `tools/environments.ts or \`gh secret delete ${name} --env ${want.name} --repo ${REPO}\``
        )
      }
    }
  }

  const declared = new Set(spec.map((e) => e.name))
  for (const extra of live.environments.filter((e) => !declared.has(e.name))) {
    failures.push(
      `Environment \`${extra.name}\` is not declared — declare it in tools/environments.ts or ` +
        `\`gh api -X DELETE "repos/${REPO}/environments/${encodeURIComponent(extra.name)}"\``
    )
  }
  ran.push('no undeclared Environment')

  const envSecrets = new Set(spec.flatMap((e) => e.secrets))
  if (live.repositorySecrets === null) {
    notRun.push('repository secrets (this token cannot list secrets)')
  } else {
    ran.push('repository secrets')
    for (const name of live.repositorySecrets.filter((s) => !allowedRepoSecrets.includes(s))) {
      failures.push(
        retired.includes(name)
          ? `${name} is a deploy credential that lives in 1Password now — ` +
              `\`gh secret delete ${name} --repo ${REPO}\``
          : envSecrets.has(name)
            ? `${name} is still a repository secret, readable from any branch — once the Environment ` +
              `holds it: \`gh secret delete ${name} --repo ${REPO}\``
            : `${name} is an undeclared repository secret — add it to REPOSITORY_SECRETS or ` +
              `\`gh secret delete ${name} --repo ${REPO}\``
      )
    }
  }

  if (live.readableOutside !== null) {
    ran.push(
      `${envSecrets.size} Environment secret(s) unreadable outside their Environment, ` +
        `${retired.length} deploy credential(s) unreadable in GitHub`
    )
    for (const name of live.readableOutside.filter((s) => envSecrets.has(s))) {
      failures.push(
        `${name} is readable by a job with no Environment, so a repository- or organisation-level ` +
          'copy exists — delete that copy; the Environment keeps its own'
      )
    }
    for (const name of live.readableOutside.filter((s) => retired.includes(s))) {
      failures.push(
        `${name} is readable in GitHub Actions, so a repository- or organisation-level copy ` +
          'exists — delete it; the credential lives in the kith-town-ci 1Password Environment'
      )
    }
  }

  return { failures, notRun, ran }
}

/** A ruleset as the API reports it, reduced to what the declaration states. */
export type LiveRuleset = {
  name: string
  enforcement: string
  include: string[]
  exclude: string[]
  /** null when the token may not see bypass actors. */
  bypassActors: BypassActorSpec[] | null
  rules: string[]
  requiredChecks: { context: string; integration_id?: number }[]
  strict: boolean
  codeScanning: CodeScanningSpec[]
}

/**
 * Pure comparison of a declared ruleset against the live one. `null` means the
 * token could not list rulesets; `undefined` that no ruleset has the name.
 */
export function compareRuleset(spec: RulesetSpec, have: LiveRuleset | null | undefined): Verdict {
  const failures: string[] = []
  const what = `ruleset \`${spec.name}\``
  if (have === null)
    return { failures, notRun: [`${what} (this token cannot read rulesets)`], ran: [] }
  if (have === undefined) {
    return {
      failures: [`${what} does not exist — create it as tools/environments.ts declares`],
      notRun: [],
      ran: [],
    }
  }
  if (have.enforcement !== 'active') failures.push(`${what} is \`${have.enforcement}\`, not active`)
  if (!same(have.include, spec.include) || have.exclude.length > 0) {
    failures.push(
      `${what} targets include [${have.include.join(', ')}] exclude [${have.exclude.join(', ')}], ` +
        `declared include [${spec.include.join(', ')}] and no exclusions`
    )
  }
  const actors = (l: readonly BypassActorSpec[]) =>
    l.map((a) => `${a.actor_type}:${a.actor_id ?? '-'}:${a.bypass_mode}`)
  if (have.bypassActors !== null && !same(actors(have.bypassActors), actors(spec.bypassActors)))
    failures.push(
      `${what} has bypass actors [${actors(have.bypassActors)}], declared [${actors(spec.bypassActors)}]`
    )
  if (!same(have.rules, spec.rules)) {
    failures.push(
      `${what} carries rules [${sorted(have.rules).join(', ')}], declared [${sorted(spec.rules).join(', ')}]`
    )
  }
  const contexts = have.requiredChecks.map((c) => c.context)
  if (!same(contexts, spec.requiredChecks)) {
    failures.push(
      `${what} requires [${sorted(contexts).join(', ')}], declared ` +
        `[${sorted(spec.requiredChecks).join(', ')}]`
    )
  }
  for (const c of have.requiredChecks.filter((c) => c.integration_id !== ACTIONS_APP_ID)) {
    failures.push(
      `${what} takes \`${c.context}\` from ${c.integration_id ?? 'any source'}, not GitHub Actions ` +
        `(${ACTIONS_APP_ID}) — any app could post it`
    )
  }
  if (spec.requiredChecks.length > 0 && !have.strict)
    failures.push(`${what} does not require branches to be up to date before merging`)
  const key = (t: CodeScanningSpec) =>
    `${t.tool}:${t.security_alerts_threshold}:${t.alerts_threshold}`
  if (!same(have.codeScanning.map(key), spec.codeScanning.map(key))) {
    failures.push(
      `${what} code scanning is [${have.codeScanning.map(key).join(', ')}], declared ` +
        `[${spec.codeScanning.map(key).join(', ')}]`
    )
  }
  return { failures, notRun: [], ran: [`${what}: rules, required checks, code scanning`] }
}

// ─── live reads and writes (gh api) ─────────────────────────────────────────

export type GhResult =
  | { ok: true; json: unknown }
  | { ok: false; status: number | null; message: string }

/** `gh api <args>` with an optional JSON body; injected in tests. */
export type GhApi = (args: string[], input?: unknown) => GhResult

const gh: GhApi = (args, input) => {
  const proc = Bun.spawnSync(
    ['gh', 'api', ...args, ...(input === undefined ? [] : ['--input', '-'])],
    {
      stdin: input === undefined ? 'ignore' : new TextEncoder().encode(JSON.stringify(input)),
      stdout: 'pipe',
      stderr: 'pipe',
    }
  )
  const out = proc.stdout.toString()
  if (proc.exitCode === 0) return { ok: true, json: out.trim() ? JSON.parse(out) : null }
  const message = `${proc.stderr.toString()}${out}`.trim()
  const status = Number(/HTTP (\d{3})/.exec(message)?.[1] ?? Number.NaN)
  return { ok: false, status: Number.isNaN(status) ? null : status, message }
}

function must(res: GhResult, what: string): unknown {
  if (res.ok) return res.json
  throw new Error(`${what}: ${res.message}`)
}

/** A secret listing the token may not be allowed to read: 403/404 → null. */
function secretNames(api: GhApi, path: string): string[] | null {
  const res = api([`${path}?per_page=100`])
  if (!res.ok && (res.status === 403 || res.status === 404)) return null
  const body = must(res, `GET ${path}`) as { secrets: { name: string }[] }
  return body.secrets.map((s) => s.name)
}

type ApiEnvironment = {
  name: string
  deployment_branch_policy: { protected_branches: boolean; custom_branch_policies: boolean } | null
  protection_rules?: {
    type: string
    reviewers?: { type: string; reviewer?: { login?: string; slug?: string } }[]
  }[]
}

/** An Environment's required reviewers: a user's login, or `team:<slug>`. */
const reviewerLogins = (e: ApiEnvironment): string[] =>
  (e.protection_rules ?? [])
    .filter((r) => r.type === 'required_reviewers')
    .flatMap((r) => r.reviewers ?? [])
    .map((r) => (r.type === 'User' ? r.reviewer?.login : `team:${r.reviewer?.slug ?? '?'}`))
    .filter((l): l is string => typeof l === 'string')

function branchPolicies(api: GhApi, env: string): { id: number; name: string; type?: string }[] {
  const body = must(
    api([
      `repos/${REPO}/environments/${encodeURIComponent(env)}/deployment-branch-policies?per_page=100`,
    ]),
    `GET ${env} branch policies`
  ) as { branch_policies: { id: number; name: string; type?: string }[] }
  return body.branch_policies
}

export function readLive(
  secretsFromEnv: boolean,
  api: GhApi = gh,
  env: Record<string, string | undefined> = process.env
): LiveState {
  const body = must(api([`repos/${REPO}/environments?per_page=100`]), 'GET environments') as {
    environments: ApiEnvironment[]
  }
  const declared = new Set(ENVIRONMENTS.map((e) => e.name))
  const environments = body.environments.map((e): LiveEnvironment => {
    const p = e.deployment_branch_policy
    const policy = !p ? 'none' : p.custom_branch_policies ? 'custom' : 'protected'
    const tracked = declared.has(e.name)
    return {
      name: e.name,
      policy,
      branches:
        tracked && policy === 'custom'
          ? branchPolicies(api, e.name)
              .filter((b) => (b.type ?? 'branch') === 'branch')
              .map((b) => b.name)
          : null,
      secrets: tracked
        ? secretNames(api, `repos/${REPO}/environments/${encodeURIComponent(e.name)}/secrets`)
        : null,
      reviewers: tracked ? reviewerLogins(e) : null,
    }
  })
  const envSecrets = [...ENVIRONMENTS.flatMap((e) => e.secrets), ...RETIRED_SECRETS]
  return {
    environments,
    repositorySecrets: secretNames(api, `repos/${REPO}/actions/secrets`),
    readableOutside: secretsFromEnv ? envSecrets.filter((name) => (env[name] ?? '') !== '') : null,
  }
}

type ApiRule = { type: string; parameters?: Record<string, unknown> }
type ApiRuleset = {
  id: number
  name: string
  enforcement: string
  conditions?: { ref_name?: { include?: string[]; exclude?: string[] } }
  bypass_actors?: BypassActorSpec[]
  rules?: ApiRule[]
}

/** The named branch ruleset, `undefined` when none has the name, `null` when unreadable. */
export function readRuleset(name: string, api: GhApi = gh): LiveRuleset | null | undefined {
  const list = api([`repos/${REPO}/rulesets?per_page=100`])
  if (!list.ok && (list.status === 403 || list.status === 404)) return null
  const id = (must(list, 'GET rulesets') as ApiRuleset[]).find((r) => r.name === name)?.id
  if (id === undefined) return undefined
  const r = must(api([`repos/${REPO}/rulesets/${id}`]), `GET ruleset ${name}`) as ApiRuleset
  const rules = r.rules ?? []
  const params = (type: string) => rules.find((x) => x.type === type)?.parameters ?? {}
  const checks = params('required_status_checks')
  return {
    name: r.name,
    enforcement: r.enforcement,
    include: r.conditions?.ref_name?.include ?? [],
    exclude: r.conditions?.ref_name?.exclude ?? [],
    bypassActors: r.bypass_actors ?? null,
    rules: rules.map((x) => x.type),
    requiredChecks:
      (checks.required_status_checks as LiveRuleset['requiredChecks'] | undefined) ?? [],
    strict: checks.strict_required_status_checks_policy === true,
    codeScanning:
      (params('code_scanning').code_scanning_tools as CodeScanningSpec[] | undefined) ?? [],
  }
}

/**
 * Create/update each declared Environment, its branch policies and its required
 * reviewers. Never touches secrets. `reviewers` is always sent, `[]` included, so
 * the PUT states the whole protection rather than leaving a reviewer the
 * declaration does not name.
 */
export function apply(
  api: GhApi = gh,
  environments: readonly EnvironmentSpec[] = ENVIRONMENTS
): string[] {
  const done: string[] = []
  for (const env of environments) {
    const path = `repos/${REPO}/environments/${encodeURIComponent(env.name)}`
    const reviewers = (env.reviewers ?? []).map((login) => {
      const user = must(api([`users/${login}`]), `GET user ${login}`) as { id: number }
      return { type: 'User', id: user.id }
    })
    must(
      api(['-X', 'PUT', path], {
        deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
        reviewers,
      }),
      `PUT ${env.name}`
    )
    done.push(`${env.name}: custom deployment branch policy`)
    if (reviewers.length > 0) done.push(`${env.name}: requires ${env.reviewers?.join(', ')}`)
    const have = branchPolicies(api, env.name)
    for (const branch of env.branches.filter((b) => !have.some((h) => h.name === b))) {
      must(
        api(['-X', 'POST', `${path}/deployment-branch-policies`], { name: branch, type: 'branch' }),
        `POST ${env.name} branch policy ${branch}`
      )
      done.push(`${env.name}: admits ${branch}`)
    }
    for (const stale of have.filter((h) => !env.branches.includes(h.name))) {
      must(
        api(['-X', 'DELETE', `${path}/deployment-branch-policies/${stale.id}`]),
        `DELETE ${stale.name}`
      )
      done.push(`${env.name}: no longer admits ${stale.name}`)
    }
  }
  return done
}

/** Compare (and with `--apply`, set) the live settings; returns the exit code. */
export function main(
  argv: readonly string[] = process.argv.slice(2),
  {
    api = gh,
    env = process.env,
    log = console.log,
    error = console.error,
  }: {
    api?: GhApi
    env?: Record<string, string | undefined>
    log?: (line: string) => void
    error?: (line: string) => void
  } = {}
): number {
  const args = new Set(argv)
  for (const a of args) {
    if (!['--apply', '--secrets-from-env', '--require-all'].includes(a)) {
      error(`unknown argument ${a}`)
      return 2
    }
  }
  if (args.has('--apply')) {
    for (const line of apply(api)) log(`applied  ${line}`)
  }
  const verdicts = [
    compare(
      ENVIRONMENTS,
      REPOSITORY_SECRETS,
      readLive(args.has('--secrets-from-env'), api, env),
      RETIRED_SECRETS
    ),
    compareRuleset(MAIN_RULESET, readRuleset(MAIN_RULESET.name, api)),
  ]
  const notRun = verdicts.flatMap((v) => v.notRun)
  const failures = [
    ...verdicts.flatMap((v) => v.failures),
    ...(args.has('--require-all') ? notRun.map((line) => `not run: ${line}`) : []),
  ]
  for (const line of verdicts.flatMap((v) => v.ran)) log(`checked  ${line}`)
  for (const line of notRun) log(`not run  ${line}`)
  if (notRun.length > 0 && env.GITHUB_ACTIONS === 'true') {
    log(
      `::warning title=Settings not fully verified::${notRun.length} check(s) not run with this token: ${notRun.join('; ')}`
    )
  }
  if (failures.length) {
    error(`\n${failures.length} drift(s) from tools/environments.ts:`)
    for (const f of failures) error(`  - ${f}`)
    return 1
  }
  log(`\n${REPO}: Environments and the \`main\` ruleset match tools/environments.ts`)
  return 0
}

if (import.meta.main) process.exit(main())
