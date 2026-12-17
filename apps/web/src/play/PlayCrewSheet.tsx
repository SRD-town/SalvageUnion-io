/**
 * PlayCrewSheet — a crewmate's pilot sheet, read-only, as an overlay over
 * Play (play.md §7): tapping a Crew line opens it, Escape or ✕ closes it, and
 * Play stays where it was underneath.
 *
 * Built the way `SheetView` builds a crewmate's sheet, without its router
 * and tab-title side effects: the Game's listing (`useGameListing`) as a
 * read-only store, so the sheet shows their mech and crawler too and stays
 * live as they play. Nothing is adopted into the entity store (ADR-037).
 *
 * The overlay is level 0 (play.md §12); the note is an unlabelled Callout,
 * under the sheet's band (the shared sheet layout's read-only note).
 */

import { useMemo } from 'react'
import { SheetBannerContext } from '../build/sheet/readOnlyBanner.model'
import {
  makeReadOnlySheetStore,
  sheetDataFromListing,
} from '../build/sheet/readOnlySheetStore.model'
import { Sheet } from '../build/sheet/Sheet'
import { SheetOwnsPage } from '../build/sheet/sheetTab.model'
import { Callout, ModalShell, Pending } from '../components/index'
import { playCopy } from '../messages/play'
import { useGameListing } from '../replica/gameListing'

type PlayCrewSheetProps = {
  gameId: string
  /** The crewmate's pilot (its link id), or null when nothing is open. */
  pilotId: string | null
  name: string
  onClose: () => void
}

export function PlayCrewSheet({ gameId, pilotId, name, onClose }: PlayCrewSheetProps) {
  return (
    <ModalShell
      open={pilotId !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={playCopy('readOnly', { name })}
      // The page width: a sheet lays itself out by the window's width, so in a
      // narrower dialog its vitals and its tables' last columns ran into each other.
      width="page"
    >
      {pilotId !== null && <CrewSheetBody gameId={gameId} pilotId={pilotId} />}
    </ModalShell>
  )
}

function CrewSheetBody({ gameId, pilotId }: { gameId: string; pilotId: string }) {
  const listing = useGameListing(gameId)
  const store = useMemo(
    () => (listing ? makeReadOnlySheetStore(sheetDataFromListing(listing)) : null),
    [listing]
  )
  if (store === null) return <Pending label={playCopy('theirSheet')} />
  return (
    // Laid out for the dialog, not the window (`styles/play/sheet.css`).
    <div className="su-play-sheet">
      {/* Inside Play's page: its pages swap in place, Play's address untouched;
          the note sits under the band, where a read-only sheet says so. */}
      <SheetOwnsPage.Provider value={false}>
        <SheetBannerContext.Provider
          value={
            <div className="su-sheet-note">
              <Callout>{playCopy('youAreReadingACrewmates')}</Callout>
            </div>
          }
        >
          <Sheet kind="pilot" id={pilotId} store={store} readOnly />
        </SheetBannerContext.Provider>
      </SheetOwnsPage.Provider>
    </div>
  )
}
