import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { GENERATED_PATHS } from '../check-generated'

/**
 * The agent setup in `.claude/`. The hooks themselves (generated-file guard,
 * typecheck, session start and status) come from the kithtown plugin, which
 * tests them in kith-town/kith-town; what is ours is checked here:
 * `.claude/generated-paths` (the plugin guard's extra paths), `.claude/pins`
 * (the binaries its session-start may fetch), the plugin's enablement, and
 * the permission rules in `.claude/settings.json`.
 *
 * Generated files are guarded by a hook, not `Edit(...)` deny rules: Claude
 * Code applies Edit deny rules to the Bash sandbox too, which blocked the
 * generators themselves. What can drift is the list: a new generated path it
 * does not cover is silently editable.
 */

const ROOT = join(import.meta.dir, '..', '..')

const settings: {
  permissions: { allow: string[]; ask: string[]; deny: string[] }
  hooks?: unknown
  enabledPlugins?: Record<string, boolean>
  extraKnownMarketplaces?: Record<string, { source: { repo?: string } }>
} = await Bun.file(join(ROOT, '.claude', 'settings.json')).json()
const { allow, ask, deny } = settings.permissions

/**
 * The plugin guard's rule for `.claude/generated-paths`, as
 * `guard-generated.sh` applies it: shell patterns on `/<path>`, `*` crossing
 * `/`, a leading `!` exempting. The list is self-contained (the plugin's own
 * defaults are not counted), so a narrower plugin release cannot open these.
 */
const extra = readFileSync(join(ROOT, '.claude', 'generated-paths'), 'utf8')
  .split('\n')
  .filter((line) => !line.startsWith('#'))
  .map((line) => line.replace(/\s+#.*$/, '').trim())
  .filter(Boolean)
const glob = (pattern: string) =>
  new RegExp(
    `^${pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*')
      .replace(/\?/g, '.')}$`
  )
const editDenied = (path: string): boolean => {
  const p = `/${path}`
  if (extra.some((line) => line.startsWith('!') && glob(line.slice(1)).test(p))) return false
  return extra.filter((line) => !line.startsWith('!')).some((pattern) => glob(pattern).test(p))
}

describe('the kithtown plugin', () => {
  test('is enabled from the kith-town marketplace', () => {
    expect(settings.enabledPlugins?.['kithtown@kithtown']).toBe(true)
    expect(settings.extraKnownMarketplaces?.kithtown?.source.repo).toBe('kith-town/kith-town')
  })

  // The plugin's hooks stand aside for a repo hook of the same name, and the
  // settings' own hooks would run beside them: neither is wanted.
  test('no repo hooks shadow or double the plugin’s', () => {
    expect(settings.hooks).toBeUndefined()
    expect(() => readdirSync(join(ROOT, '.claude', 'hooks'))).toThrow()
  })
})

describe('.claude/generated-paths', () => {
  test.each([
    ['a generated JSON schema', 'packages/salvageunion-reference/schemas/chassis.schema.json'],
    ['generated lib code', 'packages/salvageunion-reference/lib/generated/registry.ts'],
    ['the router tree', 'apps/web/src/routeTree.gen.ts'],
    ['anything under dist', 'apps/web/dist/index.html'],
    ['the lockfile', 'bun.lock'],
    ['the schema catalog', 'packages/salvageunion-reference/schemas/index.json'],
    ['a build-info file', 'apps/web/tsconfig.tsbuildinfo'],
  ])('blocks editing %s', (_label, path) => {
    expect(editDenied(path)).toBe(true)
  })

  test.each([
    [
      'a Zod schema — the file you SHOULD edit',
      'packages/salvageunion-reference/lib/schemas/chassis.ts',
    ],
    ['an app component', 'apps/web/src/components/Foo.tsx'],
    ['a tool', 'tools/check-path-filters.ts'],
    ['a doc', 'docs/README.md'],
  ])('allows editing %s', (_label, path) => {
    expect(editDenied(path)).toBe(false)
  })

  // An `Edit(...)` deny rule also becomes a Bash sandbox write deny, so the
  // generators that write these paths would fail with EPERM again.
  test('no Edit deny rule shadows the hook in the sandbox', () => {
    expect(deny.filter((rule) => rule.startsWith('Edit('))).toEqual([])
  })

  // Parity with `bun run check generated`. The Record is typed over the
  // GENERATED_PATHS union, so a new entry there fails typecheck until it is
  // mapped here — and then this test fails until the guard covers it.
  const REPRESENTATIVE: Record<
    (typeof GENERATED_PATHS)[number],
    { file: string; denied: boolean }
  > = {
    // Only its GENERATED:BEGIN/END span is generated; the rest is hand-written.
    'packages/salvageunion-reference/lib/index.ts': {
      file: 'packages/salvageunion-reference/lib/index.ts',
      denied: false,
    },
    'apps/web/src/routeTree.gen.ts': {
      file: 'apps/web/src/routeTree.gen.ts',
      denied: true,
    },
    'apps/web/worker-configuration.d.ts': {
      file: 'apps/web/worker-configuration.d.ts',
      denied: true,
    },
    'apps/discord-bot/worker-configuration.d.ts': {
      file: 'apps/discord-bot/worker-configuration.d.ts',
      denied: true,
    },
  }

  test.each([...GENERATED_PATHS])('mirrors GENERATED_PATHS entry %s', (path) => {
    expect(editDenied(REPRESENTATIVE[path].file)).toBe(REPRESENTATIVE[path].denied)
  })
})

describe('settings.json deny rules', () => {
  test.each(['npm', 'yarn', 'pnpm'])('denies %s, directly and behind bunx', (pm) => {
    expect(deny).toContain(`Bash(${pm} *)`)
    expect(deny).toContain(`Bash(bunx ${pm}*)`)
  })

  // `Bash(gh *)` and the git allow rules would otherwise run these unprompted;
  // CLAUDE.md's Merging section forbids a hand rebase or a force push.
  test.each([
    'Bash(gh pr close*)',
    'Bash(gh release create*)',
    'Bash(git rebase*)',
    'Bash(git push --force-with-lease*)',
    'Bash(git push * --force-with-lease*)',
  ])('asks before %s', (rule) => {
    expect(ask).toContain(rule)
  })

  // `Bash(bun *)` and `Bash(bunx *)` would otherwise run these unprompted
  // against the live account: production D1 has no per-statement undo.
  test.each([
    'Bash(*wrangler* d1 execute*)',
    'Bash(*wrangler*--remote*)',
    'Bash(*wrangler* rollback*)',
    'Bash(*d1-migrate*)',
    'Bash(*environments.ts*--apply*)',
  ])('asks before %s', (rule) => {
    expect(ask).toContain(rule)
  })

  // `Bash(git *)` allows every other git command, so the ones that discard
  // work with no undo still ask. Discarding a path's uncommitted edits
  // (`checkout -- <path>`, `restore`), `rm` and `branch -d` do not: the owner
  // chose that, each is the agent's own work or recoverable from a commit.
  test.each([
    'Bash(git clean*)',
    'Bash(git checkout -f*)',
    'Bash(git checkout --force*)',
    'Bash(git reset --keep*)',
    'Bash(git tag -d*)',
    'Bash(git update-ref -d*)',
    'Bash(git reflog expire*)',
    'Bash(git gc*)',
  ])('asks before %s', (rule) => {
    expect(ask).toContain(rule)
  })

  // `git -C <worktree> …` is how an agent reaches a worktree, so a global
  // option alone does not ask. Each guarded command is listed again behind
  // one (`git -* …`), and the options that swap the repo or its config ask.
  const behindGlobalOption = (rule: string) => rule.replace('Bash(git ', 'Bash(git -* ')
  test.each([
    'Bash(git -c*)',
    'Bash(git -* -c *)',
    'Bash(git --git-dir*)',
    'Bash(git --work-tree*)',
  ])('asks before %s', (rule) => {
    expect(ask).toContain(rule)
  })
  test.each(['Bash(git rebase*)', 'Bash(git clean*)', 'Bash(git branch -D*)', 'Bash(git gc*)'])(
    'asks before %s behind a global option',
    (rule) => {
      expect(ask).toContain(behindGlobalOption(rule))
    }
  )
  test.each(['Bash(git stash*)', 'Bash(git reset --hard*)', 'Bash(git worktree remove*)'])(
    'denies %s behind a global option',
    (rule) => {
      expect(deny).toContain(rule)
      expect(deny).toContain(behindGlobalOption(rule))
    }
  )
  test.each([
    '--force',
    '--force *',
    ' -f',
    ' -f *',
    '--mirror*',
    '--force-with-lease*',
    '--no-verify*',
  ])('guards git -C … push %s', (flag) => {
    expect([...ask, ...deny]).toContain(`Bash(git -* push*${flag})`)
  })
  test('no blanket ask on a git global option', () => {
    expect(ask).not.toContain('Bash(git -*)')
  })

  test.each(['rebase', 'push --force-with-lease'])('never allows git %s outright', (cmd) => {
    expect(allow.filter((rule) => rule.startsWith(`Bash(git ${cmd}`))).toEqual([])
  })

  test.each(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'])(
    'gitignores a foreign lockfile: %s',
    async (lockfile) => {
      const proc = Bun.spawn(['git', 'check-ignore', '-q', '--no-index', lockfile], { cwd: ROOT })
      expect(await proc.exited).toBe(0)
    }
  )
})

describe('.claude/rules path globs', () => {
  // A rule loads only when an edited file matches one of its `paths:` globs, so a
  // glob that matches nothing tracked (a moved directory, a gitignored output)
  // is a rule that silently never loads there.
  const tracked = Bun.spawnSync(['git', 'ls-files'], { cwd: ROOT })
    .stdout.toString()
    .split('\n')
    .filter(Boolean)
  const rulesDir = join(ROOT, '.claude', 'rules')
  const globs = readdirSync(rulesDir)
    .filter((name) => name.endsWith('.md'))
    .flatMap((name) => {
      const front = /^---\n([\s\S]*?)\n---/.exec(readFileSync(join(rulesDir, name), 'utf-8'))
      return [...(front?.[1] ?? '').matchAll(/^\s*-\s*'?([^'\n]+?)'?\s*$/gm)].map(
        (m): [string, string] => [name, m[1] as string]
      )
    })

  test('every rule declares at least one glob', () => {
    expect(globs.length).toBeGreaterThan(0)
    const withGlobs = new Set(globs.map(([rule]) => rule))
    const rules = readdirSync(rulesDir).filter((name) => name.endsWith('.md'))
    expect(rules.filter((rule) => !withGlobs.has(rule))).toEqual([])
  })

  test.each(globs)('%s: %s matches a tracked file', (_rule, glob) => {
    const matcher = new Bun.Glob(glob)
    expect(tracked.some((path) => matcher.match(path))).toBe(true)
  })

  test('game-domain edits load the data-access and bot rules', () => {
    const loading = (path: string) =>
      globs.filter(([, glob]) => new Bun.Glob(glob).match(path)).map(([rule]) => rule)
    expect(loading('packages/game-domain/src/schemas/pilot.ts')).toContain('app-data-access.md')
    expect(loading('packages/game-domain/src/botWire.ts')).toEqual(
      expect.arrayContaining(['app-data-access.md', 'discord-bot.md'])
    )
  })
})

describe('the typecheck the plugin hook runs', () => {
  test('the script the hook runs exists in the real root manifest', async () => {
    const manifest = await Bun.file(join(ROOT, 'package.json')).json()
    expect(manifest.scripts.typecheck).toBeString()
  })

  // A workspace is checked by its own tsconfig.json, which the root script
  // must name, or by the root project's `include`.
  test('the root typecheck reaches every workspace', async () => {
    const manifest = await Bun.file(join(ROOT, 'package.json')).json()
    const projects = new Set((manifest.scripts.typecheck as string).split('tsc -b ')[1]?.split(' '))
    // Comment-stripped: tsconfig.json is JSONC.
    const root = (await Bun.file(join(ROOT, 'tsconfig.json')).text())
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/\/\*.*?\*\//g, '')
    const { include } = JSON.parse(root) as { include: string[] }
    expect(projects).toContain('.')
    let seen = 0
    for (const dir of ['apps/*', 'packages/*', 'tools']) {
      for await (const path of new Bun.Glob(`${dir}/package.json`).scan(ROOT)) {
        const project = path.replace('/package.json', '')
        const own = await Bun.file(join(ROOT, project, 'tsconfig.json')).exists()
        if (own) expect(projects).toContain(project)
        else expect(include.some((i) => project === i || project.startsWith(`${i}/`))).toBe(true)
        seen++
      }
    }
    expect(seen).toBeGreaterThan(4)
  })
})

describe('.claude/pins', () => {
  const pins = new Map(
    readFileSync(join(ROOT, '.claude', 'pins'), 'utf8')
      .split('\n')
      .filter((line) => line.trim() && !line.startsWith('#'))
      .map((line) => line.trim().split(/\s+/) as [string, string])
  )

  test.each(['linux-x64', 'linux-aarch64', 'darwin-x64', 'darwin-aarch64'])(
    "packageManager's Bun has a recorded sha256 for %s",
    async (platform) => {
      const manifest = await Bun.file(join(ROOT, 'package.json')).json()
      const want = String(manifest.packageManager).replace(/^bun@/, '')
      expect(pins.get(`bun-${want}-${platform}`)).toMatch(/^[0-9a-f]{64}$/)
    }
  )

  test.each(['amd64', 'arm64'])('the 1Password CLI has a recorded sha256 for %s', (arch) => {
    const op = [...pins].filter(([name]) => name.startsWith('op-') && name.endsWith(`-${arch}`))
    expect(op).toHaveLength(1)
    expect(op[0]?.[1]).toMatch(/^[0-9a-f]{64}$/)
  })
})
