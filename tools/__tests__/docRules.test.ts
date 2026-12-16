/**
 * Tests for `tools/docRules.ts`, this repo's own doc-drift checks. Every case
 * runs against a throwaway fixture tree; the repo's own state is what
 * `bun run check doc-drift` asserts.
 */

import { afterAll, describe, expect, it } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { checkDecisions } from '../docDecisions'
import { checkAreaCitations, checkRetiredClaims, checkTerseShape } from '../docRules'

const fixtureRoots: string[] = []

afterAll(() => {
  for (const root of fixtureRoots) rmSync(root, { recursive: true, force: true })
})

/** Materialise a throwaway repo-shaped tree from `path → contents`. */
function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'doc-drift-'))
  fixtureRoots.push(root)
  for (const [relPath, contents] of Object.entries(files)) {
    const full = join(root, relPath)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, contents)
  }
  return root
}

/** `fixture`, made a git repo with every file but `untracked` staged, for the git-listing defaults. */
function gitFixture(files: Record<string, string>, untracked: Record<string, string> = {}): string {
  const root = fixture(files)
  const git = (...args: string[]) => {
    const proc = Bun.spawnSync(['git', ...args], { cwd: root, stderr: 'pipe' })
    if (proc.exitCode !== 0) throw new Error(proc.stderr.toString())
  }
  git('init', '--quiet')
  git('add', '--all')
  for (const [relPath, contents] of Object.entries(untracked)) {
    mkdirSync(dirname(join(root, relPath)), { recursive: true })
    writeFileSync(join(root, relPath), contents)
  }
  return root
}

describe('checkRetiredClaims', () => {
  it('fails an agent doc that repeats a retired claim, and leaves the ADRs their history', () => {
    const root = fixture({
      '.claude/rules/x.md': 'Signed out, writes go to the in-memory backend.\n',
      '.claude/hooks/h.sh': '# formats with prettier\n',
      '.env.example': '# unset = in-memory only\n',
      'CLAUDE.md': 'Commit with /ship.\n',
      'docs/ARCHITECTURE.md':
        '# Architecture\n\n## Decisions\n\n1. **ADR-001 Local-first, no backend**\n   Superseded.\n',
    })
    const failures = checkRetiredClaims(root).failures.join('\n')
    expect(failures).toContain('.claude/rules/x.md:1 matches /in-memory (?:backend|only)/i')
    expect(failures).toContain('.claude/hooks/h.sh:1 matches /prettier/i')
    expect(failures).toContain('.env.example:1 matches /in-memory (?:backend|only)/i')
    expect(failures).toContain('CLAUDE.md:1 matches /\\/ship\\b/')
    expect(failures).not.toContain('ARCHITECTURE')
  })

  it('fails each claim the account-gated, Convex-only design retired', () => {
    const root = fixture({
      '.claude/rules/a.md': 'Anonymous play stays first-class.\n',
      '.claude/rules/b.md': 'Signing in is optional: first-class for *building*.\n',
      '.claude/rules/c.md': 'Signed out, in-memory work is lost on reload.\n',
      '.claude/rules/d.md': 'A Solo build has no Convex URL.\n',
      '.claude/rules/e.md': 'Guard on isConvexConfigured().\n',
      '.claude/rules/f.md': 'Reads are salvage-tolerant.\n',
      'docs/ARCHITECTURE.md':
        '# Architecture\n\n## Decisions\n\n1. **ADR-001 Old**\n   Superseded: anonymous play stayed first-class.\n',
    })
    const failures = checkRetiredClaims(root).failures
    for (const doc of ['a', 'b', 'c', 'd', 'e', 'f']) {
      expect(failures.some((f) => f.startsWith(`.claude/rules/${doc}.md:1 matches`))).toBe(true)
    }
    expect(failures.join('\n')).not.toContain('ARCHITECTURE')
  })

  it('passes a doc that states the current design', () => {
    const root = fixture({
      'CLAUDE.md':
        'Signed out, the app is read-only. Use `bun run test`.\n' +
        'The bot is a first-class authenticated client.\n',
    })
    expect(checkRetiredClaims(root).failures).toEqual([])
  })
})

describe('checkAreaCitations', () => {
  const doc = (areas: string): string =>
    ['# Architecture', '', '## Areas', '', areas, '## Decisions', ''].join('\n')

  it('passes anchored Areas cited by slug, and the section headings', () => {
    const root = fixture({
      'docs/ARCHITECTURE.md': doc(
        '1. **CI** <a id="ci"></a>\n   Runs.\n2. **Repository settings** <a id="repo-settings"></a>\n   Pinned.\n'
      ),
      'ci.yml': '# why: docs/ARCHITECTURE.md#ci and ARCHITECTURE.md#repo-settings.\n',
      'docs/README.md': '[CI](ARCHITECTURE.md#ci); [ADRs](ARCHITECTURE.md#decisions).\n',
    })
    const result = checkAreaCitations(root, ['ci.yml', 'docs/README.md'])
    expect(result.failures).toEqual([])
    expect(result.ok).toContain('2 Areas anchored; 4 ARCHITECTURE.md# citations in 2 files')
  })

  it('fails an Area with no anchor, a repeated or malformed one', () => {
    const root = fixture({
      'docs/ARCHITECTURE.md': doc(
        [
          '1. **CI** <a id="ci"></a>',
          '2. **Deploy**',
          '3. **Previews** <a id="ci"></a>',
          '4. **Sentry** <a id="Sentry"></a>',
          '',
        ].join('\n')
      ),
    })
    expect(checkAreaCitations(root, []).failures).toEqual([
      'docs/ARCHITECTURE.md:6 is an Area with no anchor. End its headline line with ` <a id="slug"></a>` (lowercase, hyphenated).',
      'docs/ARCHITECTURE.md:7 repeats the anchor #ci. Give each Area its own.',
      'docs/ARCHITECTURE.md:8 is an Area with no anchor. End its headline line with ` <a id="slug"></a>` (lowercase, hyphenated).',
    ])
  })

  it('fails an Area cited by number, by title, by the whole section, or by a slug that does not exist', () => {
    const root = fixture({
      'docs/ARCHITECTURE.md': doc('1. **CI** <a id="ci"></a>\n'),
      'docs/README.md': 'Combat: Areas 17\u201320; settings: Area 9.\n[x](ARCHITECTURE.md#areas)\n',
      'tools/x.ts':
        '// see docs/ARCHITECTURE.md#ci-runs.\n// docs/ARCHITECTURE.md ("CI gate"); ARCHITECTURE.md § CI\n',
    })
    expect(checkAreaCitations(root, ['docs/README.md', 'tools/x.ts']).failures).toEqual([
      'docs/README.md:1 cites "Areas 17" by number, which shifts when an Area is inserted. Cite its anchor: `ARCHITECTURE.md#slug`.',
      'docs/README.md:1 cites "Area 9" by number, which shifts when an Area is inserted. Cite its anchor: `ARCHITECTURE.md#slug`.',
      "docs/README.md:2 cites ARCHITECTURE.md#areas, the whole section. Cite the Area's own anchor.",
      'tools/x.ts:1 cites ARCHITECTURE.md#ci-runs, which is no heading or anchor in docs/ARCHITECTURE.md.',
      'tools/x.ts:2 cites ARCHITECTURE.md by a section title (` ("`), which nothing resolves. Cite its anchor: `ARCHITECTURE.md#slug`.',
      'tools/x.ts:2 cites ARCHITECTURE.md by a section title (` §`), which nothing resolves. Cite its anchor: `ARCHITECTURE.md#slug`.',
    ])
  })

  it('greps the tracked files citing an Area by default, exempting the checker and its tests', () => {
    const root = gitFixture({
      'docs/ARCHITECTURE.md': doc('1. **CI** <a id="ci"></a>\n'),
      'docs/README.md': 'See ARCHITECTURE.md#gone.\n',
      'notes.txt': 'Nothing to see.\n',
      'tools/docRules.ts': '// ARCHITECTURE.md#also-gone is a fixture.\n',
    })
    expect(checkAreaCitations(root).failures).toEqual([
      'docs/README.md:1 cites ARCHITECTURE.md#gone, which is no heading or anchor in docs/ARCHITECTURE.md.',
    ])
  })

  it('throws when git grep itself fails, rather than reading it as no matches', () => {
    const root = fixture({ 'docs/ARCHITECTURE.md': doc('1. **CI** <a id="ci"></a>\n') })
    expect(() => checkAreaCitations(root)).toThrow(/git grep failed/)
  })

  it('fails a doc with no Areas', () => {
    const root = fixture({ 'docs/ARCHITECTURE.md': doc('') })
    expect(checkAreaCitations(root, []).failures).toEqual([
      'docs/ARCHITECTURE.md has no numbered entries under `## Areas`.',
    ])
  })
})

describe('checkDecisions', () => {
  const doc = (entries: string): string => `# Architecture\n\n## Decisions\n\n${entries}`
  const entry = (n: number, text: string): string =>
    `${n}. **ADR-${String(n).padStart(3, '0')} Title**\n   ${text}\n`

  it('fails, and stops, when the doc that holds the ADRs is missing', () => {
    expect(checkDecisions(fixture({}), 2)).toEqual({
      ok: '',
      failures: ['docs/ARCHITECTURE.md, which holds the ADRs, does not exist.'],
    })
  })

  it('passes ADR-001 to the floor, entry N naming ADR-N under ## Decisions', () => {
    const root = fixture({
      'docs/ARCHITECTURE.md': doc(entry(1, 'Accepted.') + entry(2, 'Accepted.')),
    })
    expect(checkDecisions(root, 2).failures).toEqual([])
  })

  it('fails a missing, repeated, misnumbered, misplaced or headed ADR', () => {
    const root = fixture({
      'docs/ARCHITECTURE.md': [
        '## Areas',
        '',
        '1. **ADR-001 Misplaced**',
        '',
        '## Decisions',
        '',
        '2. **ADR-002 Two**',
        '2. **ADR-002 Again**',
        '4. **ADR-003 Misnumbered**',
        '',
        '## ADR-006',
        '',
        '```md',
        '7. **ADR-007 Fenced**',
        '```',
      ].join('\n'),
    })
    const failures = checkDecisions(root, 4).failures.join('\n')
    expect(failures).toContain('docs/ARCHITECTURE.md:3 is an ADR entry outside `## Decisions`')
    expect(failures).toContain('lists ADR-002 2 times')
    expect(failures).toContain('docs/ARCHITECTURE.md:9 numbers ADR-003 as entry 4')
    expect(failures).toContain('has no ADR-004 entry')
    expect(failures).toContain('docs/ARCHITECTURE.md:11 heads an ADR')
    expect(failures).not.toContain('ADR-007')
  })

  it('passes a gap named on the Retired line, and fails one listed both ways', () => {
    const retired = 'Retired (superseded; text in git): ADR-002, ADR-003.\n\n'
    const passing = fixture({
      'docs/ARCHITECTURE.md': doc(retired + entry(1, 'Accepted.') + entry(4, 'Accepted.')),
    })
    expect(checkDecisions(passing, 4).failures).toEqual([])
    const failing = fixture({
      'docs/ARCHITECTURE.md': doc(retired + entry(1, 'Accepted.') + entry(2, 'Accepted.')),
    })
    expect(checkDecisions(failing, 3).failures).toEqual([
      'docs/ARCHITECTURE.md lists ADR-002 as an entry and as retired. Keep one.',
    ])
  })

  it('passes an ADR folded into the one Area whose headline names it', () => {
    const areas = '## Areas\n\n1. **Data** · ADR-002, ADR-003 <a id="data"></a>\n   The rule.\n\n'
    const root = fixture({
      'docs/ARCHITECTURE.md': `# Architecture\n\n${areas}## Decisions\n\n${entry(1, 'Accepted.')}`,
    })
    expect(checkDecisions(root, 3).failures).toEqual([])
  })

  it('fails an ADR folded twice, or folded and kept as an entry', () => {
    const areas = [
      '## Areas',
      '',
      '1. **Data** · ADR-001, ADR-002 <a id="data"></a>',
      '2. **Pages (ADR-003)** <a id="pages"></a>',
      '3. **Rules** · ADR-002 <a id="rules"></a>',
      '',
    ].join('\n')
    const root = fixture({
      'docs/ARCHITECTURE.md': `${areas}\n## Decisions\n\n${entry(1, 'Accepted.')}${entry(3, 'Accepted.')}`,
    })
    expect(checkDecisions(root, 3).failures).toEqual([
      'docs/ARCHITECTURE.md lists ADR-001 as an entry and as folded. Keep one.',
      "docs/ARCHITECTURE.md folds ADR-002 into 2 Areas (lines 3, 5). A rule lives once: name it on one Area's headline.",
    ])
  })

  it('fails an amendment the amended entry does not name', () => {
    const root = fixture({
      'docs/ARCHITECTURE.md': doc(
        entry(1, 'Accepted; amended by ADR-003.') +
          entry(2, 'Accepted.') +
          entry(3, 'Accepted. Amends ADR-001; supersedes ADR-002.')
      ),
    })
    expect(checkDecisions(root, 3).failures).toEqual([
      "docs/ARCHITECTURE.md: ADR-003 supersedes ADR-002, but ADR-002's entry does not name " +
        'ADR-003. Add "amended by ADR-003" there.',
    ])
  })
  it('passes a full-text ADR file linked from its entry', () => {
    const root = fixture({
      'docs/ARCHITECTURE.md': doc(
        `1. **ADR-001 Title** · [full text](adr/001-one.md)\n   Accepted.\n${entry(2, 'Accepted.')}`
      ),
      'docs/adr/001-one.md': '# ADR-001: One\n\nBody.\n',
    })
    expect(checkDecisions(root, 2).failures).toEqual([])
  })

  it('fails an ADR file that is misnamed, unlinked, orphaned, repeated or malformed', () => {
    const root = fixture({
      'docs/ARCHITECTURE.md': doc(entry(1, 'Accepted.') + entry(2, 'Accepted.')),
      'docs/adr/001-one.md': '# ADR-001: One\n',
      'docs/adr/002-two.md': '# ADR-003: Wrong\n',
      'docs/adr/002-again.md': '---\nstatus: accepted\n---\n\n# ADR-002: Again\n',
      'docs/adr/009-orphan.md': '# ADR-009: Orphan\n',
      'docs/adr/ADR-004.md': '# ADR-004\n',
    })
    const failures = checkDecisions(root, 2).failures.join('\n')
    expect(failures).toContain('docs/adr/ADR-004.md is not an ADR file')
    expect(failures).toContain(
      'docs/ARCHITECTURE.md:5 is ADR-001, whose full text is docs/adr/001-one.md'
    )
    expect(failures).toContain(
      'ADR-002 has two files, docs/adr/002-again.md and docs/adr/002-two.md'
    )
    expect(failures).toContain('docs/adr/002-again.md has front-matter')
    expect(failures).toContain('docs/adr/002-two.md opens on "# ADR-003: Wrong"')
    expect(failures).toContain('docs/adr/009-orphan.md has no ADR-009 entry')
  })
})

describe('checkTerseShape', () => {
  it('passes headline entries of at most two indented lines', () => {
    const root = fixture({
      'docs/ARCHITECTURE.md':
        '# A\n\nIntro.\n\n## Areas\n\n1. **One**\n   a\n   b\n10. **Ten**\n    c\n',
    })
    expect(checkTerseShape(root, ['docs/ARCHITECTURE.md']).failures).toEqual([])
  })

  it('fails a long entry, prose between entries, and a missing doc', () => {
    const root = fixture({
      'docs/ARCHITECTURE.md':
        '## Areas\n\n1. **One**\n   a\n   b\n   c\n2. **Two**\n\nA paragraph.\n',
    })
    const failures = checkTerseShape(root, ['docs/ARCHITECTURE.md', 'docs/GONE.md']).failures
    expect(failures).toEqual([
      'docs/ARCHITECTURE.md:3 runs 3 lines under its headline; the limit is 2. Cut it: history is in git.',
      'docs/ARCHITECTURE.md:9 is prose between entries. Fold it into an entry or cut it.',
      'TERSE_DOCS names docs/GONE.md, which does not exist. Remove the entry.',
    ])
  })
})
