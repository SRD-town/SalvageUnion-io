/**
 * The entity module's face (hard rule R7): the parts of the forms
 * that the rest of the library composes into its own strips and heads. A
 * Slab's summary and a titled box's band are `Chips`, a titled container's band
 * is the Compact's `Head` and its art window the Compact's `Art`, a dialog wears an
 * entity's `paintFor`. Everything else
 * under `parts/` is the forms' own, and Biome's `noRestrictedImports` refuses
 * an `entity/parts` path outside `components/entity/`. The forms themselves
 * (`Compact`, `CompactFrame`, `Mini`, `Entity`) are imported from `forms/` and the
 * module root by their own paths; the app outside `components/` takes all of
 * it through the components barrel. A static page's island runtime takes the
 * forms' no-React halves from `staticRuntime.ts`.
 */

export { Art } from './parts/Art'
export { actionTypeStamps } from './parts/actionStamps'
export { Chips } from './parts/Chips'
export type { ChipSet } from './parts/chipSet'
export { costCell } from './parts/chipSet'
export { factCells } from './parts/factCells'
export { factRef } from './parts/factRefs'
export { Head } from './parts/Head'
export { INDEX_NAME, INDEX_NAME_CAPS } from './parts/indexName'
export { KindLabel } from './parts/KindLabel'
export { Lead } from './parts/Lead'
export { PeekCell } from './parts/PeekCell'
export type { Paint } from './parts/paint'
export { holeBand, paintFor } from './parts/paint'
export { statTerm, TRAINING_POINTS } from './parts/statTerms'
export { ChipLink, Tag, Tags } from './parts/Tags'
export { TermChip } from './parts/TermChip'
export type { TagItem } from './parts/tagItems'
export { mentionRef, relation, traitTags } from './parts/tagItems'
