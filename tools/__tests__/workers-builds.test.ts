import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import type { Shell } from '../workers-builds'
import { buildEnv, cli, previewName, previewOrigin, SHELL } from '../workers-builds'

type Call = { cmd: string; cwd?: string; env?: Record<string, string | undefined> }

/** A shell that records what it ran and answers reads from `reads` (a missing key fails). */
function fakeShell(reads: Record<string, string> = {}, files: Record<string, string> = {}) {
  const calls: Call[] = []
  const sh: Shell = {
    run(cmd, opts = {}) {
      calls.push({ cmd: cmd.join(' '), cwd: opts.cwd, env: opts.env })
    },
    read(cmd) {
      return reads[cmd.join(' ')] ?? null
    },
    file(path) {
      const hit = Object.entries(files).find(([end]) => path.endsWith(end))
      if (!hit) throw new Error(`no file ${path}`)
      return hit[1]
    },
  }
  return { sh, calls, ran: () => calls.map((c) => c.cmd) }
}

const GIT = {
  'git rev-parse --is-shallow-repository': 'false\n',
  'git rev-parse HEAD': 'abcdef1234567890\n',
}

describe('previewName', () => {
  it('makes a branch a DNS label', () => {
    expect(previewName('claude/project-thread-48l9jd')).toBe('claude-project-thread-48l9jd')
    expect(previewName('su-io-4.5')).toBe('su-io-4-5')
    expect(previewName('Feature/Big__Thing-')).toBe('feature-big-thing')
  })

  it('fits the host label with the Worker name, never ending in a dash', () => {
    const name = previewName(`${'a'.repeat(55)}/b`)
    expect(`${name}-su-srd`.length).toBeLessThanOrEqual(63)
    expect(name.endsWith('-')).toBe(false)
  })

  it('refuses a branch that names nothing', () => {
    expect(() => previewName('///')).toThrow()
  })
})

describe('buildEnv', () => {
  it('builds main for production', () => {
    expect(buildEnv({ WORKERS_CI_COMMIT_SHA: 'abc' }, 'main', 'local')).toEqual({
      VITE_COMMIT_REF: 'abc',
      VITE_SITE_ORIGIN: '',
    })
  })

  it('builds any other branch for its own Preview', () => {
    expect(buildEnv({}, 'claude/x', 'local')).toEqual({
      VITE_COMMIT_REF: 'local',
      VITE_SITE_ORIGIN: 'https://claude-x-su-srd.alxjrvs.workers.dev',
    })
    expect(previewOrigin('claude-x')).toBe('https://claude-x-su-srd.alxjrvs.workers.dev')
  })
})

describe('cli', () => {
  // Each refusal is printed for the build log; keep it out of the run's output.
  let logged: ReturnType<typeof spyOn>
  beforeEach(() => {
    logged = spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => logged.mockRestore())

  it('names its commands when given none', () => {
    expect(cli([], {})).toBe(2)
  })

  it('never deploys off main, nor previews main', () => {
    expect(cli(['deploy'], { WORKERS_CI_BRANCH: 'claude/x' })).toBe(1)
    expect(cli(['deploy-bot'], { WORKERS_CI_BRANCH: 'claude/x' })).toBe(1)
    expect(cli(['preview'], { WORKERS_CI_BRANCH: 'main' })).toBe(1)
  })

  it('refuses to ship the bot without its token', () => {
    expect(cli(['deploy-bot'], { WORKERS_CI_BRANCH: 'main' })).toBe(1)
  })
})

describe('the commands', () => {
  let logged: ReturnType<typeof spyOn>[]
  beforeEach(() => {
    logged = [spyOn(console, 'log'), spyOn(console, 'error')].map((s) =>
      s.mockImplementation(() => {})
    )
  })
  afterEach(() => {
    for (const s of logged) s.mockRestore()
  })

  it('builds main for production at the build commit, deepening a shallow clone', () => {
    const { sh, calls, ran } = fakeShell({
      ...GIT,
      'git rev-parse --is-shallow-repository': 'true\n',
    })
    expect(cli(['build'], { WORKERS_CI_BRANCH: 'main', WORKERS_CI_COMMIT_SHA: 'sha1' }, sh)).toBe(0)
    expect(ran()).toEqual(['git fetch --unshallow --no-tags origin', 'bun --filter web build'])
    expect(calls[1]?.env).toEqual({ VITE_COMMIT_REF: 'sha1', VITE_SITE_ORIGIN: '' })
  })

  it("on a CI runner, installs Playwright's Chromium first: the build photographs the reference cards", () => {
    const { sh, ran } = fakeShell(GIT)
    expect(cli(['build'], { CI: 'true', WORKERS_CI_BRANCH: 'main' }, sh)).toBe(0)
    expect(ran()).toEqual([
      'bunx playwright install chromium --only-shell',
      'bun --filter web build',
    ])
  })

  it('on Workers Builds (WORKERS_CI, no CI), installs it too', () => {
    const { sh, ran } = fakeShell(GIT)
    expect(cli(['build'], { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'main' }, sh)).toBe(0)
    expect(ran()).toEqual([
      'bunx playwright install chromium --only-shell',
      'bun --filter web build',
    ])
  })

  it("builds a branch git names for that branch's Preview", () => {
    const { sh, calls } = fakeShell({ ...GIT, 'git rev-parse --abbrev-ref HEAD': 'feat/x\n' })
    expect(cli(['build'], {}, sh)).toBe(0)
    expect(calls[0]?.env).toEqual({
      VITE_COMMIT_REF: 'abcdef1234567890',
      VITE_SITE_ORIGIN: 'https://feat-x-su-srd.alxjrvs.workers.dev',
    })
  })

  it('fails when git cannot answer', () => {
    expect(cli(['build'], {}, fakeShell().sh)).toBe(1)
  })

  it('deploys main: migrations, the Worker, then the smoke list', () => {
    const { sh, ran } = fakeShell()
    expect(cli(['deploy'], { WORKERS_CI_BRANCH: 'main' }, sh)).toBe(0)
    expect(ran()).toEqual([
      'bun tools/d1-migrate.ts su-shared',
      'bunx wrangler deploy',
      'bash tools/smoke-production.sh',
    ])
  })

  const ORIGIN = 'https://claude-x-su-srd.alxjrvs.workers.dev'
  const OUT = {
    'preview.ndjson': `${JSON.stringify({ type: 'preview', preview_urls: [`${ORIGIN}/`] })}\n`,
  }
  const OWN = 'bunx wrangler preview secret list --name claude-x --json'
  const BASE = 'bunx wrangler preview base-config secret list --json'

  it('previews a branch under its own name, at the origin its links name', () => {
    const { sh, calls, ran } = fakeShell({}, OUT)
    const env = { WORKERS_CI_BRANCH: 'claude/x', WORKERS_CI_COMMIT_SHA: 'abcdef1234567890' }
    expect(cli(['preview'], env, sh)).toBe(0)
    expect(ran()).toEqual([
      'bun tools/d1-migrate.ts su-shared-preview',
      'bunx wrangler preview --name claude-x --message claude-x@abcdef123456',
    ])
    expect(calls[1]?.env?.WRANGLER_OUTPUT_FILE_PATH).toEndWith('preview.ndjson')
  })

  it('remakes a Preview that lacks a base config secret, keeps one that has them all, and stops when it cannot tell', () => {
    const lacking = fakeShell(
      { ...GIT, [OWN]: '[{"name":"A"}]', [BASE]: '[{"name":"A"},{"name":"B"}]' },
      OUT
    )
    expect(cli(['preview'], { WORKERS_CI_BRANCH: 'claude/x' }, lacking.sh)).toBe(0)
    expect(lacking.ran()).toContain('bunx wrangler preview delete --name claude-x -y')

    const whole = fakeShell({ ...GIT, [OWN]: '[{"name":"A"}]', [BASE]: '[{"name":"A"}]' }, OUT)
    expect(cli(['preview'], { WORKERS_CI_BRANCH: 'claude/x' }, whole.sh)).toBe(0)
    expect(whole.ran().some((c) => c.includes('delete'))).toBe(false)

    // An existing Preview whose base secrets can't be listed is never trusted blind.
    const unknown = fakeShell({ ...GIT, [OWN]: '[{"name":"A"}]' }, OUT)
    expect(cli(['preview'], { WORKERS_CI_BRANCH: 'claude/x' }, unknown.sh)).toBe(1)
  })

  it('fails a Preview that answers somewhere its links do not name', () => {
    const elsewhere = {
      'preview.ndjson': JSON.stringify({
        type: 'preview',
        preview_urls: ['https://other.workers.dev'],
      }),
    }
    const { sh } = fakeShell(GIT, elsewhere)
    expect(cli(['preview'], { WORKERS_CI_BRANCH: 'claude/x' }, sh)).toBe(1)
  })

  it('deploys the bot, then its slash commands under its public application id', () => {
    const { sh, calls, ran } = fakeShell(
      {},
      { 'wrangler.jsonc': '"DISCORD_APPLICATION_ID": "123"' }
    )
    expect(cli(['deploy-bot'], { WORKERS_CI_BRANCH: 'main', DISCORD_TOKEN: 't' }, sh)).toBe(0)
    expect(ran()).toEqual(['bunx wrangler deploy', 'bun run deploy-commands:global'])
    expect(calls[1]?.env).toEqual({ DISCORD_CLIENT_ID: '123' })
  })

  it('stops the bot when its config names no application', () => {
    const { sh } = fakeShell({}, { 'wrangler.jsonc': '{}' })
    expect(cli(['deploy-bot'], { WORKERS_CI_BRANCH: 'main', DISCORD_TOKEN: 't' }, sh)).toBe(1)
  })
})

describe('the real shell', () => {
  it('runs, reads and fails as the commands expect', () => {
    const logged = spyOn(console, 'log').mockImplementation(() => {})
    SHELL.run(['true'])
    expect(() => SHELL.run(['false'])).toThrow()
    logged.mockRestore()
    expect(SHELL.read(['echo', 'hi'])).toBe('hi\n')
    expect(SHELL.read(['false'])).toBeNull()
    expect(SHELL.file(import.meta.path)).toContain('the real shell')
  })
})
