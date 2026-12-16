import { describe, expect, test } from 'bun:test'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * `tools/smoke-production.sh` — the one production smoke list.
 *
 * Two properties are asserted. The WIRING: both the production deploy and the
 * nightly job run this script, and the nightly notifier judges that job, so a
 * regression between deploys opens the tracking issue. The FAILURE REPORTING:
 * with every request failing, the script runs all checks, reports each one with
 * a readable status, and exits 1.
 */

const ROOT = join(import.meta.dir, '..', '..')
const SCRIPT = join(ROOT, 'tools', 'smoke-production.sh')
const WORKFLOWS = join(ROOT, '.github', 'workflows')

const workflow = (name: string) => readFileSync(join(WORKFLOWS, name), 'utf-8')

describe('smoke-production wiring', () => {
  test('the production deploy runs the script after the Worker ships', () => {
    // deploy.yml runs `bun tools/workers-builds.ts deploy` (ADR-033 §4).
    const deploy = readFileSync(join(ROOT, 'tools', 'workers-builds.ts'), 'utf-8')
    const ship = deploy.indexOf("sh.run(['bunx', 'wrangler', 'deploy'], { cwd: WEB })")
    const smoke = deploy.indexOf("sh.run(['bash', 'tools/smoke-production.sh'])")
    expect(ship).toBeGreaterThan(-1)
    expect(smoke).toBeGreaterThan(ship)
  })

  test('the nightly workflow runs it unconditionally and its notifier judges it', () => {
    const nightly = workflow('e2e-nightly.yml')
    const jobs = (Bun.YAML.parse(nightly) as { jobs: Record<string, { if?: string }> }).jobs
    expect(nightly).toContain('run: bash tools/smoke-production.sh')
    expect(jobs['production-smoke']?.if).toBeUndefined()
    expect(nightly).toMatch(/needs: \[[^\]]*\bproduction-smoke\b[^\]]*\]/)
    // The shared nightly-report judges every needed job: anything but
    // `success` is broken, so a skipped smoke still opens the issue.
    expect(nightly).toContain('uses: jrvs-works/ci/nightly-report@v1')
    expect(nightly).toMatch(/results: \$\{\{ toJSON\(needs\) \}\}/)
  })
})

describe('smoke-production failure reporting', () => {
  test('an unreachable production reports every check as 000 and exits 1', async () => {
    // A fake `curl` that behaves like a transport failure: it still prints the
    // -w status (`000`) and exits non-zero.
    const bin = mkdtempSync(join(tmpdir(), 'smoke-bin-'))
    try {
      const fake = join(bin, 'curl')
      writeFileSync(
        fake,
        '#!/usr/bin/env bash\nfor a in "$@"; do [ "$a" = "%{http_code}" ] && printf 000; done\nexit 7\n'
      )
      chmodSync(fake, 0o755)

      const proc = Bun.spawn(['bash', SCRIPT], {
        cwd: ROOT,
        env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      const [stderr, exitCode] = await Promise.all([new Response(proc.stderr).text(), proc.exited])

      expect(exitCode).toBe(1)
      // Every check ran rather than the first failure aborting the script.
      expect(stderr).toContain('FAIL srd home — wanted 200, got 000\n')
      expect(stderr).toContain(
        'FAIL bot token accepted and the app configured — wanted 200, got 000\n'
      )
      expect(stderr).toContain("FAIL artwork origin robots.txt has no 'Disallow: /'")
      expect(stderr).not.toContain('000000')
    } finally {
      rmSync(bin, { recursive: true, force: true })
    }
  })
})
