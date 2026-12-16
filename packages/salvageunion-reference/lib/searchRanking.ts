/**
 * SU's search ranking: the kit's (`kithtown`, the one every kit site shares),
 * with what Salvage Union adds as data: the aliases its readers type and a
 * boost for the kinds that are the rules. Every matcher (the browser index,
 * the server's walk, the bot) ranks through here, so they never disagree.
 */
import type { SearchMatchFacts as KitSearchMatchFacts, SearchRanking } from 'kithtown'
import {
  scoreSearchMatch as kitScoreSearchMatch,
  searchAliases as kitSearchAliases,
  searchAliasTable,
  searchNameWords,
} from 'kithtown'

export {
  matchSearchTokens,
  type SearchQuery,
  searchNameWords,
  searchOneSlipAway,
  searchSquashedName,
  searchWordForm,
  searchWordStem,
  suggestSearchQuery,
  tokenizeSearchQuery,
} from 'kithtown'

/**
 * What a reader types for a rule other than its name: a stat's abbreviation as
 * the sheets print it, a table by its famous result, and the phrases players
 * say at the table ("long range", "who goes first"). By the name of the
 * entity it finds; a whole query equal to one ranks just under an exact name,
 * so the page it names leads. Search's own list: never a field of the game data.
 */
const ALIASES_AS_PRINTED: Readonly<Record<string, readonly string[]>> = {
  'Ability Points': ['AP'],
  // The range bands, as they are said.
  Close: ['close range', 'range bands'],
  'Core Mechanic': ['nat 20', 'natural 20', 'nat 1', 'natural 1', 'd20'],
  'Crawler Downtime': ['TP', 'Training Points'],
  'Energy Points': ['EP'],
  Far: ['far range', 'range bands'],
  'Group Initiative': ['initiative', 'turn order', 'who goes first'],
  'Hit Points': ['HP'],
  Long: ['long range', 'range bands'],
  // How far a Mech goes on its turn, as the table asks it.
  'Map Movement': ['how far'],
  'Mech Damage': ['my mech hits 0 SP'],
  Medium: ['medium range', 'range bands'],
  Move: ['how far'],
  'Multi-attack': ['can I shoot twice'],
  Range: ['range bands'],
  'Salvage Value': ['SV'],
  'Structure Points': ['SP'],
  'Tech Level': ['TL'],
  // A rule with no entry of its own: the site's index gives it a row (`searchIndexBuild`).
  'Training Points': ['TP'],
  'Turn action': ['can I shoot twice'],
}

/**
 * The kinds that ARE the rules: on a query that matched prose alone ("turn
 * order", "combat") they come ahead of the hundreds of entities whose text
 * happens to hold the words; on a name tier it only breaks a tie ("scrap":
 * the rule leads).
 */
export const RULES_KIND_BOOST: Readonly<Record<string, number>> = {
  guides: 4,
  keywords: 3,
  traits: 3,
  'roll-tables': 2,
}

let ranking: SearchRanking | undefined

/** SU's ranking, built on first use: a page that only matches names never builds the aliases. */
function rankingOf(): SearchRanking {
  ranking ??= { aliases: searchAliasTable(ALIASES_AS_PRINTED), kindBoost: RULES_KIND_BOOST }
  return ranking
}

/** The aliases of the entity of this lowered name, or none. */
export function searchAliases(nameText: string): readonly string[] {
  return kitSearchAliases(nameText, rankingOf().aliases)
}

/** What a matcher knows about one hit: the kit's facts, the kind as SU's schema name. */
export type SearchMatchFacts = Omit<KitSearchMatchFacts, 'kind'> & {
  /** The entity's schema: the rules' own kinds rank ahead on equal terms. */
  schemaName?: string
}

/** The score from which the kit adds no kind boost: its name-prefix tier. */
const KIT_BOOST_UNDER = 50

/**
 * A hit's score on the kit's tiers, with SU's aliases and rules-kind boost.
 * The kit adds the boost only under its name-prefix tier; from there SU adds
 * a thousandth of it, a tie-break that never crosses a tier, so a rule leads
 * another kind's entry of the same name ("scrap": the keyword over the ability).
 */
export function scoreSearchMatch(facts: SearchMatchFacts): number {
  const { schemaName, ...rest } = facts
  const score = kitScoreSearchMatch(
    schemaName === undefined ? rest : { ...rest, kind: schemaName },
    rankingOf()
  )
  const boost = facts.embedded ? 0 : (RULES_KIND_BOOST[schemaName ?? ''] ?? 0)
  return score >= KIT_BOOST_UNDER ? score + boost / 1000 : score
}

/**
 * A text as the kit's matcher reads one: its words, single-spaced, one space
 * in front ("carried" finds "Carry weight" only so). A matcher tests a token
 * against this and the raw text both.
 */
export function searchHaystack(text: string): string {
  return ` ${searchNameWords(text.toLowerCase()).join(' ')}`
}

const SENTENCE_MARKS = '?!,;:'

/** A word without the sentence marks it ends on. A loop, not a pattern: a pattern backtracks on a long run of marks. */
export function withoutSentenceMarks(word: string): string {
  let end = word.length
  while (end > 0 && SENTENCE_MARKS.includes(word[end - 1] as string)) end--
  return word.slice(0, end)
}
