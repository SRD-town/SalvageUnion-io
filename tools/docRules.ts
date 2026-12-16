/**
 * SalvageUnion.io's own doc rules, run by the kit's `doc-drift` gate as its `extra` checks
 * (gates.config.ts): no retired claim, Areas cited by anchor, each ADR once in
 * docs/ARCHITECTURE.md, terse entries, session loads within their ceilings, and no comment
 * narrating history. The generic doc checks (paths, scripts, fix hints, links, size) are the kit's.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkCommentHistory } from 'gates/lib/commentHistory'
import { checkSessionLoad } from 'gates/lib/sessionLoad'
import type { DocCheck, DocVerdict } from 'kithtown/gates'
import { headingSlugs, liveDocs } from 'kithtown/gates'
import { SESSION_CEILINGS, SESSION_PROFILES } from './docBudgets'
import { checkDecisions, entriesOf, liveTextOf } from './docDecisions'

/** The outcome of one check: `failures` empty means it passed. */
export type CheckResult = DocVerdict

/** The docs beyond the kit's defaults that an agent follows as the repo as it is now. */
export const LIVE_DOCS = {
  files: ['docs/ARCHITECTURE.md'],
  dirs: ['docs/architecture', 'docs/agents'],
} as const

const read = (root: string, relPath: string): string => readFileSync(join(root, relPath), 'utf-8')

const hookScripts = (root: string): string[] => {
  const dir = join(root, '.claude/hooks')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => name.endsWith('.sh'))
    .sort()
    .map((name) => `.claude/hooks/${name}`)
}

// ─── claims ─────────────────────────────────────────────────────────────────

/** Claims the repo has retired, each with what is true instead. */
const RETIRED_CLAIMS: [RegExp, string][] = [
  [/local-first/i, 'The app is account-gated: persistence requires an account (ADR-034)'],
  [/no auth\/backend|do not introduce a backend/i, 'the Worker and its rooms serve (ADR-030)'],
  [
    /in-memory (?:backend|only)/i,
    'signed out, the app is read-only: see .claude/rules/app-data-access.md',
  ],
  [/\bEntityDisplay\b|\bDisplayCard\b/, 'the card shells are ReferenceEntityCard and Card'],
  [/prettier/i, 'Biome is the only formatter'],
  [/"bun test"/, 'the gate is `bun run test`'],
  [/docs\/rules\//, 'there is no rules digest: `bun run rules:extract`'],
  [/\/ship\b/, 'there is no /ship skill'],
  [
    /anonymous (?:play|visitors?)[^.\n]*first-class|first-class for \*?building/i,
    'signed out, the app is read-only; building needs an account (ADR-034)',
  ],
  [/\bin[- ]memory (?:work|play)\b/i, 'signed out holds no work: it is read-only (#1117)'],
  [/\bSolo (?:build|client)\b|isConvexConfigured/, 'every app build talks to its Worker'],
  [/salvage-tolerant/i, 'cache reads are strict: an unreadable row is skipped and refilled'],
  [
    /`gh` (?:CLI )?is (?:usually )?absent|\(no `gh`/i,
    'cloud sessions have `gh`, REST only: `gh pr`/`gh issue` get 403 (docs/ARCHITECTURE.md, Cloud sessions)',
  ],
]

/** Every doc an agent reads as instructions: live text only, so ADR entries keep their history. */
const agentDocs = (root: string): string[] => [
  ...liveDocs(root, { docs: LIVE_DOCS }),
  ...hookScripts(root),
  ...['.env.example'].filter((doc) => existsSync(join(root, doc))),
]

export function checkRetiredClaims(
  root: string,
  claims: [RegExp, string][] = RETIRED_CLAIMS
): CheckResult {
  const failures: string[] = []
  const docs = agentDocs(root)
  for (const doc of docs) {
    const text = doc.endsWith('.md') ? liveTextOf(read(root, doc)) : read(root, doc)
    for (const [index, line] of text.split('\n').entries()) {
      for (const [pattern, truth] of claims) {
        if (pattern.test(line)) {
          failures.push(`${doc}:${index + 1} matches ${pattern}, a retired claim: ${truth}.`)
        }
      }
    }
  }
  return { ok: `no agent doc repeats a retired claim (${docs.length} docs)`, failures }
}

// ─── areas ──────────────────────────────────────────────────────────────────

const AREAS_DOC = 'docs/ARCHITECTURE.md'

/** An Area's anchor, closing its headline line: ` <a id="slug"></a>`, the slug lowercase and hyphenated. */
const AREA_ANCHOR = / <a id="([a-z0-9]+(?:-[a-z0-9]+)*)"><\/a>$/

/** "Areas 17", "Area 9\u201312": an Area cited by a number, which shifts whenever one is inserted. */
const AREA_NUMBER = /\bAreas?\s+\d+/g

/** `ARCHITECTURE.md#fragment`, as a link target or a path in a comment. */
const AREAS_DOC_FRAGMENT = /\bARCHITECTURE\.md#([\w%-]+)/g

/** `ARCHITECTURE.md ("Title")`, `ARCHITECTURE.md, "Title"` or `ARCHITECTURE.md § Title`: a title nothing resolves. */
const AREAS_DOC_TITLE = /\bARCHITECTURE\.md(?: \("|, "| §)/g

/** The checker and its tests, whose fixtures cite fragments that do not exist on purpose. */
const AREA_CITATION_EXEMPT = new Set(['tools/docRules.ts', 'tools/__tests__/docRules.test.ts'])

/** Every tracked text file that cites `ARCHITECTURE.md#…`, a section by title, or an Area by number. */
function filesCitingAreas(root: string): string[] {
  const out = Bun.spawnSync(
    [
      'git',
      'grep',
      '-lIE',
      '-e',
      'ARCHITECTURE\\.md#',
      '-e',
      'ARCHITECTURE\\.md( \\("|, "| §)',
      '-e',
      'Areas? +[0-9]',
    ],
    { cwd: root }
  )
  // git grep exits 1 when nothing matches.
  if (out.exitCode > 1) throw new Error(`git grep failed: ${out.stderr.toString()}`)
  return out.stdout
    .toString()
    .split('\n')
    .filter((file) => file !== '' && !AREA_CITATION_EXEMPT.has(file))
}

export function checkAreaCitations(
  root: string,
  files: string[] = filesCitingAreas(root)
): CheckResult {
  const failures: string[] = []
  const source = read(root, AREAS_DOC)
  const areas = entriesOf(source).filter((entry) => entry.section === 'Areas')
  if (areas.length === 0) failures.push(`${AREAS_DOC} has no numbered entries under \`## Areas\`.`)
  const seen = new Set<string>()
  for (const entry of areas) {
    const at = `${AREAS_DOC}:${entry.start + 1}`
    const slug = entry.lines[0]?.match(AREA_ANCHOR)?.[1]
    if (slug === undefined) {
      failures.push(
        `${at} is an Area with no anchor. End its headline line with \` <a id="slug"></a>\` (lowercase, hyphenated).`
      )
    } else if (seen.has(slug)) {
      failures.push(`${at} repeats the anchor #${slug}. Give each Area its own.`)
    } else {
      seen.add(slug)
    }
  }
  const anchors = headingSlugs(source)
  let cited = 0
  for (const file of files) {
    for (const [index, line] of read(root, file).split('\n').entries()) {
      const at = `${file}:${index + 1}`
      for (const m of line.matchAll(AREA_NUMBER)) {
        failures.push(
          `${at} cites "${m[0]}" by number, which shifts when an Area is inserted. Cite its anchor: \`ARCHITECTURE.md#slug\`.`
        )
      }
      for (const m of line.matchAll(AREAS_DOC_TITLE)) {
        failures.push(
          `${at} cites ARCHITECTURE.md by a section title (\`${m[0].slice(m[0].indexOf(' '))}\`), which nothing resolves. Cite its anchor: \`ARCHITECTURE.md#slug\`.`
        )
      }
      for (const m of line.matchAll(AREAS_DOC_FRAGMENT)) {
        cited++
        const fragment = decodeURIComponent(m[1] as string)
        if (fragment === 'areas') {
          failures.push(
            `${at} cites ARCHITECTURE.md#areas, the whole section. Cite the Area's own anchor.`
          )
        } else if (!anchors.has(fragment)) {
          failures.push(
            `${at} cites ARCHITECTURE.md#${fragment}, which is no heading or anchor in ${AREAS_DOC}.`
          )
        }
      }
    }
  }
  return {
    ok: `${areas.length} Areas anchored; ${cited} ARCHITECTURE.md# citations in ${files.length} files resolve`,
    failures,
  }
}

// ─── shape ──────────────────────────────────────────────────────────────────

/** Docs that are numbered entries only: a bold headline, then at most two lines. */
const TERSE_DOCS = ['docs/ARCHITECTURE.md']

/** Description lines an entry may carry under its headline. */
const ENTRY_LINES = 2

export function checkTerseShape(root: string, docs: string[] = TERSE_DOCS): CheckResult {
  const failures: string[] = []
  let entries = 0
  for (const doc of docs) {
    if (!existsSync(join(root, doc))) {
      failures.push(`TERSE_DOCS names ${doc}, which does not exist. Remove the entry.`)
      continue
    }
    const source = read(root, doc)
    for (const entry of entriesOf(source)) {
      entries++
      const at = `${doc}:${entry.start + 1}`
      const extra = entry.lines.slice(1)
      if (extra.length > ENTRY_LINES) {
        failures.push(
          `${at} runs ${extra.length} lines under its headline; the limit is ${ENTRY_LINES}. Cut it: history is in git.`
        )
      }
      const stray = extra.findIndex((line) => !/^\s+\S/.test(line))
      if (stray !== -1) {
        failures.push(
          `${doc}:${(entry.at[stray + 1] as number) + 1} is prose between entries. Fold it into an entry or cut it.`
        )
      }
    }
  }
  return {
    ok: `${entries} entries in ${docs.length} terse doc(s) within ${ENTRY_LINES} lines`,
    failures,
  }
}

/** The checks gates.config.ts adds to the kit's `doc-drift` gate, each with the fix its failures print. */
export const DOC_RULES: readonly DocCheck[] = [
  {
    id: 'claims',
    fix: 'state the current design instead of the retired claim (RETIRED_CLAIMS in tools/docRules.ts)',
    run: (root) => checkRetiredClaims(root),
  },
  {
    id: 'areas',
    fix: 'cite an Area as ARCHITECTURE.md#<its anchor>; end a new Area\'s headline with <a id="slug"></a>',
    run: (root) => checkAreaCitations(root),
  },
  {
    id: 'decisions',
    fix: "fold a built ADR into the Area that holds its rule (its number on that Area's headline, its detail in the Area's docs/architecture/ spec), or keep entry N of ## Decisions as ADR-N, link its docs/adr/NNN-slug.md full text (no front-matter; the status lives in the entry) from its headline, and name the amending ADR in the amended one's entry",
    run: (root) => checkDecisions(root),
  },
  {
    id: 'shape',
    fix: 'cut the entry to a headline plus at most two lines',
    run: (root) => checkTerseShape(root),
  },
  {
    id: 'load',
    fix: "cut what the session loads, or scope a rule's paths: tighter; lower a ceiling when the check says to",
    run: (root) => checkSessionLoad(root, SESSION_PROFILES, SESSION_CEILINGS),
  },
  {
    id: 'history',
    fix: 'rewrite the comment as what is true now (packages/gates/lib/commentHistory.ts lists the phrases)',
    run: (root) => checkCommentHistory(root),
  },
]
