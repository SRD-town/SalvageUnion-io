/**
 * Salvage Union Data ORM
 *
 * Type-safe query interface for Salvage Union game data
 * Models are loaded lazily via SalvageUnionReference.preload().
 */

import { extractActions, getChassisAbilities, invalidateActionMap } from './actionResolution'
import type { ModelWithMetadata } from './BaseModel'
import type { EntitySchemaName, SchemaToEntityMap } from './generated/schemaRegistry.generated'
import { lazyModelMap, SCHEMA_REGISTRY } from './generated/schemaRegistry.generated'
import type { LazyModel } from './LazyModel'
import type { LoadProjection } from './ModelFactory'
import {
  getLoadedModel,
  isSchemaLoaded,
  loadSchemas,
  resetLoadStateForTesting,
  toPascalCase,
} from './ModelFactory'
import type { RefMetaAction, RefMetaEntity } from './schemas/index'
import { invalidateSearchIndex } from './search'

// ---------------------------------------------------------------------------
// Public API — every name below is re-exported EXPLICITLY, and each one has a
// consumer outside this package (the reference pages, the app (and their src/components) or the Discord bot;
// their tests count, since the exports map blocks deep imports).
//
// A wildcard makes the surface whatever the modules happen to export; a list
// makes adding a name a reviewable decision. To expose
// something new, add it here. Package-internal code imports from the concrete
// module, never from this barrel's re-exports.
// ---------------------------------------------------------------------------

export {
  extractPatternActions,
  extractVisibleActions,
  getChassisAbilities,
  getChoices,
  getTraits,
} from './actionResolution'
export {
  assetUrl,
  getAssetUrl,
  srdEntityPath,
  srdEntityUrl,
  srdSchemaPath,
  srdSchemaUrl,
} from './assets'
export { bookQuote } from './bookQuote'
export { parseContentBlockString, replaceChassisPlaceholder } from './contentBlockHelpers'
export {
  crawlerTechLevelOf,
  getHitPoints,
  getMinimumTechLevel,
  getName,
  getPageReference,
  getReferenceEntityName,
  getSlotsRequired,
  getSource,
  getSources,
  getStructurePoints,
  getTechLevel,
  getTechLevelNumber,
  getTree,
  techLevelLabel,
} from './entityFields'
export {
  isAbility,
  isBaseAdvancedClass,
  isChassis,
  isCoreClass,
  isCrawler,
  isCrawlerBay,
  isSystemOrModule,
  isVehicle,
} from './entityGuards'
export { formerSlugsIn, resolveFormerSlug } from './formerSlugs'
// Every Ref* entity type and the RefEntity / RefMetaEntity unions,
// generated from lib/schemas/registry.ts. Exported as a family rather than
// name by name: they are 1:1 with SchemaToEntityMap (below), so each is already
// reachable as `SchemaToEntityMap['<id>']`, and a new registry entry should not
// need a barrel edit to get its type.
export type * from './generated/entityTypes.generated'
export {
  actionCostCurrency,
  byTechLevelThenName,
  extractStaticEntitySummary,
  getEntitySchemas,
  getModel,
  getReferenceEntityData,
  getUniqueSources,
  getUniqueTechLevels,
  getUniqueTrees,
  resolveActivationCurrency,
  resolveGrantedEntities,
  type StaticEntitySummary,
  techLevelRank,
} from './helpers'
export { getInventorySlots } from './inventorySlots'
export { type EnhancedSchemaMetadata, getDataMaps, getSchemaCatalog } from './ModelFactory'
export { type NameRefCandidate, type NameRefIndex, nameRefIndex } from './nameRefIndex'
export { nameToSlug } from './nameToSlug'
export { displayTitle } from './naming'
export { SRD_SITE_URL } from './origin'
export {
  getPatterns,
  isBioTitanPattern,
  normalizePatternName,
  visiblePatterns,
} from './patterns'
export { type ChoiceSelections, resolveChoiceView } from './resolveChoiceView'
export {
  d20ForTable,
  NO_EFFECT,
  type RollOnTableOutcome,
  rollOnTable,
  type TableDice,
} from './rollOnTable'
export { SchemaNotLoadedError } from './SchemaNotLoadedError'
export type {
  RefEnumSchemaName,
  RefObjectAnyPattern,
  RefObjectBonusPerTechLevel,
  RefObjectChoice,
  RefObjectContentBlock,
  RefObjectDamage,
  RefObjectDataValue,
  RefObjectGuideStep,
  RefObjectPattern,
  RefObjectTable,
  RefObjectTrait,
} from './schemas/index'
export {
  extractContentText,
  // Search primitives. Public because every consumer that needs them today had
  // forked them instead (discord-bot + src/components forked `isSchemaName`).
  // One implementation, one behaviour.
  isSchemaName,
  patternSearchText,
  rulesSearchText,
  type SearchOptions,
  type SearchResult,
  search,
  searchIn,
} from './search'
export { searchKindQuery } from './searchKinds'
// The pure matching + ranking rules both matchers share: the ORM `search()`
// above and the reference site's compact client index. No ORM import, so a
// browser bundle pays only for these functions.
export {
  matchSearchTokens,
  scoreSearchMatch,
  searchAliases,
  searchHaystack,
  searchNameWords,
  searchOneSlipAway,
  searchSquashedName,
  suggestSearchQuery,
  tokenizeSearchQuery,
} from './searchRanking'
export { SEARCH_NAMES_IT, searchNamesTerm, searchTermScore } from './searchTerms'
export { findEntityBySlug, getEntitySlug } from './slug'
export { topLevelRollTables } from './topLevelRollTables'
export { parseTraitReferences, plainTraitText } from './traitText'
export { truncate } from './truncate'
export { resultForColumnsTable, resultForTable } from './utils/resultForTable'
export {
  toComponentsV2,
  type V2Block,
  type V2Button,
  type V2Container,
} from './view/componentsV2'
export {
  DISCORD_NEUTRAL_ACCENT,
  DISCORD_ROLL_ACCENT,
  discordAccent,
} from './view/discordAccents'
export {
  DISCORD_FOOTER,
  type DiscordBlock,
  discordCard,
  discordCardParts,
  discordCiteLine,
  linkTraitReferences,
  rangeLabel,
} from './view/discordCard'
export type { HomebrewPattern } from './view/discordEntryCard'
export {
  COMPONENT_EMBED_MAX_BYTES,
  componentEmbedJson,
  discordEntryCard,
  discordHomebrewPatternCard,
  escapeMarkdown,
} from './view/discordEntryCard'
// The entity VIEW MODEL (docs/design-system/entity-display-language.md): an
// entity resolved once into what every form draws. Its parts are public too,
// for the UI library's card helpers, which read them rather than keep a copy.
export {
  droneOwnLoadout,
  foldedActionOf,
  isTitanicAction,
  type NestedGroup,
  nestedEntityGroups,
  patternGroups,
  resolveLoadout,
  vehicleSystemNames,
} from './view/parts/children'
export {
  type AdditionalSource,
  type BookCite,
  bookName,
  CITE_SEPARATOR,
  citeLine,
  formatCite,
  formatProvenance,
  type Provenance,
  provenancePrintings,
  resolveAdditionalSources,
  resolveProvenance,
} from './view/parts/cite'
export type { ItemCondition, StatLabel } from './view/parts/facts'
export {
  ACTION_TYPE_LABELS,
  bookStats,
  CONDITION_LABELS,
  entityStats,
  opensGroup,
  STAT_LABELS,
  splitStatLine,
} from './view/parts/facts'
export { entityTone, guideTone, headerFill } from './view/parts/fill'
export {
  bayKind,
  classKind,
  entityStamp,
  isDoEntity,
  schemaDomain,
  tierNumeral,
} from './view/parts/kind'
export { firstParagraphText } from './view/parts/lead'
export { resolveTable } from './view/parts/table'
export {
  budgetFacts,
  type ChipContext,
  laneMeasure,
  type MiniChipCell,
  type MiniChips,
  type MiniLane,
  naturalContext,
  tokenChips,
} from './view/parts/tokenChips'
export {
  type FacetCell,
  facetCells,
  formatActionType,
  formatCost,
  MEASURED_KEYWORD_SHORT,
} from './view/parts/traits'
export { entityRef, glossaryRef, toEntityModel } from './view/toEntityModel'
export type {
  EntityArt,
  EntityDomain,
  EntityInstance,
  EntityModel,
  EntityPrinting,
  EntityRef,
  Fact,
  StatGroup,
  TraitMention,
} from './view/types'

// ---------------------------------------------------------------------------
// Lazy model registry — LazyModel is defined in ./LazyModel.js; the ~27
// per-schema instances (lazyModelMap), SchemaToEntityMap, and SCHEMA_REGISTRY
// are generated from lib/schemas/registry.ts by tools/generateRegistry.ts
// into ./generated/schemaRegistry.generated.js (imported above).
// ---------------------------------------------------------------------------

/**
 * Erased view of {@link lazyModelMap} for dynamic (arbitrary string id) access,
 * where the caller cannot statically know which schema's entity type applies
 * (e.g. preload() iterating a runtime list of ids). This is a checked widening,
 * not a cast: every per-schema `LazyModel<T>` is assignable to
 * `LazyModel<unknown>`, and the id → backing-model correspondence is guaranteed
 * at runtime by loadSchemas().
 */
const lazyModelsById: Record<string, LazyModel<unknown> | undefined> = lazyModelMap

export type { EntitySchemaName, SchemaToEntityMap }

// Runtime set of entity schema names (derived from registry, excludes non-entity metadata schemas)
export const EntitySchemaNames = new Set<EntitySchemaName>(
  (
    Object.entries(SCHEMA_REGISTRY) as [
      EntitySchemaName,
      { model: string; display: string; entity?: boolean },
    ][]
  )
    .filter(([, v]) => v.entity !== false)
    .map(([k]) => k)
)

// Runtime mapping from schema names to display names (derived from registry)
export const SchemaToDisplayName = Object.fromEntries(
  Object.entries(SCHEMA_REGISTRY).map(([k, v]) => [k, v.display])
) as {
  readonly [K in keyof typeof SCHEMA_REGISTRY]: (typeof SCHEMA_REGISTRY)[K]['display']
}

/**
 * Main ORM class with static model accessors
 *
 * Data is loaded lazily. Call `SalvageUnionReference.preload('all')` (or a
 * specific array of schema IDs) before accessing any model.
 */
// biome-ignore lint/complexity/noStaticOnlyClass: `SalvageUnionReference.{Model}` static accessors are the package's public API (consumed across all apps); the generator injects statics into this class body, and lib/__tests__/index.test.ts asserts they are own properties of the class.
export class SalvageUnionReference {
  // Static model properties — these are LazyModel instances that throw until
  // preload() is called. Each is exposed under its public ModelWithMetadata
  // type via a type annotation (not a cast): LazyModel<T> structurally
  // satisfies ModelWithMetadata<T>, so assignment is checked, not asserted.
  //
  // The block below is generated by tools/generateRegistry.ts from
  // lib/schemas/registry.ts (run `bun run build:package` to regenerate) and
  // injected verbatim between the markers. It is intentionally still real,
  // hand-inspectable class-body source (not a runtime mixin/base class) so
  // every property below stays a true *own* property of this class — see
  // lib/__tests__/index.test.ts's `Object.getOwnPropertyNames(SalvageUnionReference)`.
  // GENERATED:BEGIN — see tools/generateRegistry.ts
  static Abilities: ModelWithMetadata<SchemaToEntityMap['abilities']> = lazyModelMap.abilities
  static AbilityTreeRequirements: ModelWithMetadata<
    SchemaToEntityMap['ability-tree-requirements']
  > = lazyModelMap['ability-tree-requirements']
  static Actions: ModelWithMetadata<SchemaToEntityMap['actions']> = lazyModelMap.actions
  static Chassis: ModelWithMetadata<SchemaToEntityMap['chassis']> = lazyModelMap.chassis
  static Classes: ModelWithMetadata<SchemaToEntityMap['classes']> = lazyModelMap.classes
  static CrawlerBays: ModelWithMetadata<SchemaToEntityMap['crawler-bays']> =
    lazyModelMap['crawler-bays']
  static CrawlerTechLevels: ModelWithMetadata<SchemaToEntityMap['crawler-tech-levels']> =
    lazyModelMap['crawler-tech-levels']
  static Crawlers: ModelWithMetadata<SchemaToEntityMap['crawlers']> = lazyModelMap.crawlers
  static Creatures: ModelWithMetadata<SchemaToEntityMap['creatures']> = lazyModelMap.creatures
  static Distances: ModelWithMetadata<SchemaToEntityMap['distances']> = lazyModelMap.distances
  static Drones: ModelWithMetadata<SchemaToEntityMap['drones']> = lazyModelMap.drones
  static Equipment: ModelWithMetadata<SchemaToEntityMap['equipment']> = lazyModelMap.equipment
  static Factions: ModelWithMetadata<SchemaToEntityMap['factions']> = lazyModelMap.factions
  static Guides: ModelWithMetadata<SchemaToEntityMap['guides']> = lazyModelMap.guides
  static Keywords: ModelWithMetadata<SchemaToEntityMap['keywords']> = lazyModelMap.keywords
  static Meld: ModelWithMetadata<SchemaToEntityMap['meld']> = lazyModelMap.meld
  static Modules: ModelWithMetadata<SchemaToEntityMap['modules']> = lazyModelMap.modules
  static NPCs: ModelWithMetadata<SchemaToEntityMap['npcs']> = lazyModelMap.npcs
  static RollTables: ModelWithMetadata<SchemaToEntityMap['roll-tables']> =
    lazyModelMap['roll-tables']
  static Squads: ModelWithMetadata<SchemaToEntityMap['squads']> = lazyModelMap.squads
  static Systems: ModelWithMetadata<SchemaToEntityMap['systems']> = lazyModelMap.systems
  static BioTitans: ModelWithMetadata<SchemaToEntityMap['bio-titans']> = lazyModelMap['bio-titans']
  static Traits: ModelWithMetadata<SchemaToEntityMap['traits']> = lazyModelMap.traits
  static Vehicles: ModelWithMetadata<SchemaToEntityMap['vehicles']> = lazyModelMap.vehicles
  static Sources: ModelWithMetadata<SchemaToEntityMap['sources']> = lazyModelMap.sources
  static TechLevels: ModelWithMetadata<SchemaToEntityMap['tech-levels']> =
    lazyModelMap['tech-levels']
  static CatalogCategories: ModelWithMetadata<SchemaToEntityMap['catalog-categories']> =
    lazyModelMap['catalog-categories']
  // GENERATED:END

  // ---------------------------------------------------------------------------
  // preload / isLoaded API
  // ---------------------------------------------------------------------------

  /**
   * Load schemas before use.
   *
   * Files are installed as committed, with no Zod parse: CI validates them and
   * proves them parse-stable (see the header of `ModelFactory.ts`).
   *
   * @param schemas - Array of schema IDs to load, or `'all'` to load everything.
   * @param options.projection - `'list'` loads a schema's list projection
   *   (rows without their prose, `lib/listProjection.ts`) where it has one, for
   *   a listing that never prints that prose. A later full `preload` replaces it.
   * @returns Promise that resolves when all requested schemas are loaded.
   *
   * @example
   * // Load everything (safe default):
   * await SalvageUnionReference.preload('all')
   *
   * // Load only what you need (enables code-splitting):
   * await SalvageUnionReference.preload(['chassis', 'systems', 'modules'])
   *
   * // A listing: actions without their prose
   * await SalvageUnionReference.preload(['systems', 'actions'], { projection: 'list' })
   */
  public static async preload(
    schemas: string[] | 'all',
    options?: { projection?: LoadProjection }
  ): Promise<void> {
    await loadSchemas(schemas, options?.projection)
    bindLoadedModels(schemas === 'all' ? Object.keys(lazyModelsById) : schemas)
  }

  /**
   * Check whether a schema has been loaded.
   *
   * @param schemaId - The schema ID to check (e.g. `'chassis'`, `'abilities'`).
   * @param options.projection - `'list'` also counts a list-projection load.
   * @returns `true` if the schema has been loaded in full via `preload()`
   *   (or, with `projection: 'list'`, in either projection), `false` otherwise.
   */
  public static isLoaded(schemaId: string, options?: { projection?: LoadProjection }): boolean {
    return isSchemaLoaded(schemaId, options?.projection)
  }

  // ---------------------------------------------------------------------------
  // Query methods
  // ---------------------------------------------------------------------------

  /**
   * Find a single entity in a specific schema
   */
  public static findIn<T extends keyof SchemaToEntityMap>(
    schemaName: T,
    predicate: (entity: SchemaToEntityMap[T]) => boolean
  ): (SchemaToEntityMap[T] & { schemaName: T }) | undefined {
    // lazyModelMap[schemaName] is already LazyModel<SchemaToEntityMap[T]> (a
    // BaseModel<...>); only the schemaName literal narrowing needs an `as`.
    const model = lazyModelMap[schemaName]
    return model.find(predicate) as (SchemaToEntityMap[T] & { schemaName: T }) | undefined
  }

  /**
   * Find all entities matching a predicate in a specific schema
   */
  public static findAllIn<T extends keyof SchemaToEntityMap>(
    schemaName: T,
    predicate: (entity: SchemaToEntityMap[T]) => boolean
  ): (SchemaToEntityMap[T] & { schemaName: T })[] {
    const model = lazyModelMap[schemaName]
    return model.findAll(predicate) as (SchemaToEntityMap[T] & {
      schemaName: T
    })[]
  }

  /**
   * Get an entity by schema name and ID (O(1) via ID map)
   */
  public static get<T extends keyof SchemaToEntityMap>(
    schemaName: T,
    id: string
  ): (SchemaToEntityMap[T] & { schemaName: T }) | undefined {
    const model = lazyModelMap[schemaName]
    return model.getById(id) as (SchemaToEntityMap[T] & { schemaName: T }) | undefined
  }

  /**
   * Get an entity by schema name and exact `name` (O(1) via the name index).
   *
   * The name-addressed sibling of {@link get}, for a caller holding a SCHEMA ID
   * rather than a static model (`findIn('chassis', …)`, anything driven by
   * data), so it never needs `findIn(schema, (e) => e.name === x)` — a full
   * linear scan, the pattern `CLAUDE.md` bans. Exactly equivalent to that
   * predicate, including first-writer-wins on duplicates.
   *
   * The slug axis already had its schema-id-holding accessor —
   * `findEntityBySlug` (lib/slug.ts) — so only `name` was missing.
   */
  public static getByNameIn<T extends keyof SchemaToEntityMap>(
    schemaName: T,
    name: string
  ): (SchemaToEntityMap[T] & { schemaName: T }) | undefined {
    const model = lazyModelMap[schemaName]
    return model.getByName(name) as (SchemaToEntityMap[T] & { schemaName: T }) | undefined
  }

  /**
   * Resolve actions from any entity that might have actions
   */
  public static resolveActions(entity: RefMetaEntity): RefMetaAction[] | undefined {
    return getChassisAbilities(entity) ?? extractActions(entity)
  }

  /**
   * Get all entities from multiple schemas, tagged with their schema name
   */
  public static getAllBySchemaNames<K extends keyof SchemaToEntityMap>(
    schemaNames: K[]
  ): Array<{ schemaName: K; entity: SchemaToEntityMap[K] }> {
    const result: Array<{ schemaName: K; entity: SchemaToEntityMap[K] }> = []
    for (const schemaName of schemaNames) {
      // lazyModelMap is a homomorphic mapped type, so a generic indexed access
      // resolves to LazyModel<SchemaToEntityMap[K]> — no cast needed, and the
      // result is typed by the exact schemas the caller passed (e.g.
      // catalog-categories entities are never mislabelled RefMetaEntity).
      const model = lazyModelMap[schemaName]
      for (const entity of model.all()) {
        result.push({ schemaName, entity })
      }
    }
    return result
  }
}

// ---------------------------------------------------------------------------
// Module-level helpers
// ---------------------------------------------------------------------------

/**
 * Install each loaded schema's backing model into its LazyModel wrapper, then
 * drop the action map and search index so they are rebuilt with the new data.
 */
function bindLoadedModels(ids: readonly string[]): void {
  for (const id of ids) {
    const lazyModel = lazyModelsById[id]
    if (!lazyModel) continue
    if (!isSchemaLoaded(id, 'list')) continue

    try {
      const backing = getLoadedModel(id, toPascalCase(id))
      lazyModel._install(backing)
    } catch {
      // Already logged during load; skip gracefully
    }
  }

  invalidateActionMap()
  invalidateSearchIndex()
}

// ---------------------------------------------------------------------------
// Testing utilities
// ---------------------------------------------------------------------------

/**
 * Reset all lazy-loading state for testing purposes.
 * Clears ModelFactory load state AND resets all LazyModel backing models.
 * Must be called in tests that need to exercise preload from a clean state.
 */
export function resetAllForTesting(): void {
  resetLoadStateForTesting()
  for (const lazyModel of Object.values(lazyModelMap)) {
    lazyModel._reset()
  }
}

// ---------------------------------------------------------------------------
// Rules — pure game-rules logic (ADR-006) lives in ./rules/, exposed via the
// 'salvageunion-reference/rules' subpath export (package.json), NOT re-exported
// from this main barrel. Re-exporting `export * from './rules/index'` here
// would make every consumer of the main package entrypoint (including ones
// that never touch rules, like the Discord bot's lookup/roll commands)
// transitively load all rules modules via ESM's eager re-export semantics —
// inflating their bundle and diluting their test-coverage denominator with
// code they never exercise. Import rules explicitly:
//   import { computeMechCapacity } from 'salvageunion-reference/rules'
// ---------------------------------------------------------------------------
