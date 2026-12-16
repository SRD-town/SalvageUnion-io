import { createContext, useContext } from 'react'

/**
 * Where a Live Sheet's header strip is drawn: the shared sheet layout's stats
 * row (`st-sheet`'s `stats` slot, `LiveSheet`), so the kit folds it into the
 * sticky bar once it scrolls away. Null everywhere else (a companion's own
 * strip inside its card, a preview), where the strip stays in place.
 */
export const StripSlot = createContext<HTMLElement | null>(null)

/** The sheet's stats slot, or null where the strip stays where it is rendered. */
export const useStripSlot = (): HTMLElement | null => useContext(StripSlot)
