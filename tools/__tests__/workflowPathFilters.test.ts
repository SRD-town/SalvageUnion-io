import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import type { Manifest, WorkflowContext, WorkflowFile } from 'kithtown/gates'
import { loadWorkflowContext } from 'kithtown/gates'
import { checkPathFilters } from '../workflowPathFilters'

/**
 * `tools/workflowPathFilters.ts`, the `path-filters` invariant this repo adds
 * to the kit's `workflows` gate.
 *
 * Every case builds its context from YAML TEXT through `Bun.YAML.parse`, the
 * same path the real run takes, so a fixture cannot pass by being shaped
 * differently from a workflow.
 */

const REPO = join(import.meta.dir, '..', '..')
const SHA = 'a'.repeat(40)

const yaml = (path: string, text: string): WorkflowFile => ({
  path,
  doc: Bun.YAML.parse(text) as Record<string, unknown>,
})

const CI_TEXT = `
on: pull_request
jobs:
  changes:
    runs-on: ubuntu-latest
    steps:
      - uses: dorny/paths-filter@${SHA} # v4
        id: filter
        with:
          filters: |
            shared: &shared
              - 'packages/ref/**'
              - 'package.json'
              - 'bun.lock'
              - 'bunfig.toml'
              - 'vendor/**'
              - 'tsconfig*.json'
              - '.github/workflows/**'
              - '.github/actions/**'
              - 'ABOUT_JRVS.md'
              - 'LLM_STATEMENT.md'
              - 'SPECIAL_THANKS.md'
            workers:
              - *shared
              - 'apps/discord-bot/**'
            web:
              - *shared
              - 'apps/web/**'
            code:
              - 'apps/**'
  build:
    needs: [changes]
    runs-on: ubuntu-latest
    steps:
      - uses: ./.github/actions/setup-bun
      - run: |
          # bunx not-a-call-this-is-a-comment
          echo "quality-checks:"
  quality-checks:
    name: CI Success
    needs:
      - changes
      - build
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
`

function ctx(overrides: {
  ci?: string
  extra?: WorkflowFile[]
  manifests?: Record<string, Manifest>
  missing?: string[]
}): WorkflowContext & { manifests: Map<string, Manifest> } {
  const files = [
    yaml('.github/workflows/ci.yml', overrides.ci ?? CI_TEXT),
    yaml(
      '.github/workflows/codeql.yml',
      'jobs:\n  a:\n    steps:\n      - uses: github/codeql-action/init@v4\n'
    ),
    yaml(
      '.github/workflows/pr-title.yml',
      'jobs:\n  pr-title:\n    steps:\n      - run: echo ok\n'
    ),
    yaml(
      '.github/workflows/shared.yml',
      'jobs:\n  review:\n    uses: jrvs-works/ci/.github/workflows/review.yml@v1\n'
    ),
    yaml(
      '.github/workflows/nightly.yml',
      'jobs:\n  a:\n    steps:\n      - uses: ./.github/actions/setup-bun\n'
    ),
    yaml(
      '.github/workflows/other.yml',
      'jobs:\n  a:\n    steps:\n      - uses: actions/checkout@v7\n'
    ),
    ...(overrides.extra ?? []),
  ]
  const manifests = new Map<string, Manifest>(
    Object.entries(
      overrides.manifests ?? {
        'package.json': { devDependencies: { convex: '1.0.0' } },
        'apps/web/package.json': {
          name: 'srd',
          dependencies: { ref: 'workspace:*', lib: 'workspace:*' },
        },
        'apps/discord-bot/package.json': {
          name: 'discord-bot',
          dependencies: { ref: 'workspace:*', lib: 'workspace:*' },
        },
        'packages/ref/package.json': { name: 'ref' },
        'packages/lib/package.json': { name: 'lib' },
      }
    )
  )
  const missing = new Set(overrides.missing ?? [])
  return {
    files,
    manifests,
    lockBins: new Map([['@playwright/test', ['playwright']]]),
    exists: (p) => !missing.has(p) && files.some((f) => f.path === p),
  }
}

describe('the real repo', () => {
  test('path-filters passes on the tree as committed', () => {
    const real = loadWorkflowContext(REPO, ['tools', 'tools/astro-check'])
    expect(checkPathFilters(real).failures).toEqual([])
  })
})

describe('path-filters', () => {
  test('passes when every workspace dependency is covered, expanding the *shared alias', () => {
    const c = ctx({})
    for (const app of ['discord-bot', 'web']) {
      c.manifests.set(`apps/${app}/package.json`, {
        name: app,
        dependencies: { ref: 'workspace:*' },
      })
    }
    const r = checkPathFilters(c)
    expect(r.failures).toEqual([])
  })

  test('an app depending on a workspace its group does not cover fails', () => {
    const failures = checkPathFilters(ctx({})).failures.join('\n')
    expect(failures).toContain('apps/discord-bot depends on `lib` (packages/lib)')
    expect(failures).toContain('apps/web depends on `lib`')
  })

  test('an app with no filter group and no exemption fails', () => {
    const c = ctx({})
    c.manifests.set('apps/new-app/package.json', { name: 'new-app' })
    expect(checkPathFilters(c).failures.join('\n')).toContain('apps/new-app has no filter group')
  })

  test('a ci.yml whose paths-filter step moved or is not a mapping trips the scan floor', () => {
    const noStep = CI_TEXT.replace(/ {6}- uses: dorny\/paths-filter@[\s\S]*?(?= {2}build:)/, '')
    expect(checkPathFilters(ctx({ ci: noStep })).failures[0]).toBe(
      'parsed 0 filter group(s) from .github/workflows/ci.yml; expected at least 4 — the block moved.'
    )
    const listed = CI_TEXT.replace(
      /filters: \|\n[\s\S]*?(?= {2}build:)/,
      "filters: |\n            - 'apps/**'\n"
    )
    expect(checkPathFilters(ctx({ ci: listed })).failures[0]).toContain('parsed 0 filter group(s)')
  })

  test('an app mapped to a group ci.yml does not define fails, naming the group', () => {
    const c = ctx({
      ci: CI_TEXT.replace(
        "            workers:\n              - *shared\n              - 'apps/discord-bot/**'\n",
        ''
      ),
    })
    c.manifests.set('apps/discord-bot/package.json', {
      name: 'discord-bot',
      dependencies: { ref: 'workspace:*' },
    })
    expect(checkPathFilters(c).failures).toContain(
      'apps/discord-bot maps to filter group `workers`, which .github/workflows/ci.yml does not define.'
    )
  })

  /** CI_TEXT with the root manifest read by a `manifest` step instead of `shared`. */
  const withManifestStep = (outputs: string) =>
    CI_TEXT.replace("              - 'package.json'\n", '').replace(
      '    steps:\n      - uses: dorny/paths-filter@',
      `    outputs:\n${outputs}    steps:\n      - id: manifest\n        run: echo changed=true\n      - uses: dorny/paths-filter@`
    )
  const read = `\${{ steps.filter.outputs.X == 'true' || steps.manifest.outputs.changed == 'true' }}`

  test('a manifest step that reaches every *shared output stands in for package.json in shared', () => {
    const ci = withManifestStep(
      `      web: ${read.replace('X', 'web')}\n      workers: ${read.replace('X', 'workers')}\n`
    )
    expect(checkPathFilters(ctx({ ci })).failures.join('\n')).not.toContain('package.json')
  })

  test('a *shared output that does not read the manifest step fails', () => {
    const ci = withManifestStep(`      web: ${read.replace('X', 'web')}\n`)
    expect(checkPathFilters(ctx({ ci })).failures).toContainEqual(
      expect.stringContaining('output `workers` carries `*shared` but not')
    )
  })

  test("a file: override's directory must be in ci.yml's shared group", () => {
    const manifests = {
      'package.json': { overrides: { deepmerge: 'file:./vendor/deepmerge', zod: '4.0.0' } },
      'packages/ref/package.json': { name: 'ref' },
    }
    const unshared = CI_TEXT.replace("              - 'vendor/**'\n", '')
    expect(checkPathFilters(ctx({ ci: unshared, manifests })).failures).toContainEqual(
      expect.stringContaining('`file:vendor/deepmerge`')
    )
    expect(checkPathFilters(ctx({ manifests })).failures.join('\n')).not.toContain('file:')
  })

  test('a workspace: dependency no workspace declares fails rather than passing as covered', () => {
    const c = ctx({})
    c.manifests.set('apps/discord-bot/package.json', {
      name: 'discord-bot',
      dependencies: { ref: 'workspace:*', ghost: 'workspace:*', zod: '4.0.0' },
    })
    expect(checkPathFilters(c).failures).toContain(
      'apps/discord-bot depends on workspace `ghost`, which no workspace declares.'
    )
  })
})
