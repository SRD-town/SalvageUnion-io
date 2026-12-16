import type { UnitsStore } from '../../replica/units'
/**
 * Sheet — root live-sheet component on the LiveSheet shell. Resolves
 * the entity + its SoftLink composition (the
 * resolver in composition.model.ts), then dispatches to ONE per-kind view
 * (PilotLiveSheet / MechLiveSheet / CrawlerLiveSheet):
 * hero = entity-card-writ-large with live trackers, linked entities as rail
 * chips (live mini stats, whole-chip navigation), variant sheet as the body.
 *
 * Linked entities are not co-rendered as full sheets — they live in the rail
 * and navigate.
 *
 * Stats are store-backed: hero trackers write current* fields through the
 * entity store; the condensed strip reads the same record, so hero and strip
 * stay in lockstep (§4.1). Sheet keeps the (deliberately broad) store
 * subscription — composition is cross-type, every linked record renders
 * live — and hands the views resolved data via props.
 */

import type { SheetKind } from 'game-domain/entityKinds'
import { cockpitPath, sheetPath } from 'game-domain/entityKinds'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { EntityRef } from 'game-domain/schemas/entity'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { CSSProperties, ReactNode } from 'react'
import { lazy, Suspense, useEffect, useState } from 'react'
import type { HeaderMenuItem } from '../../components/index'
import { Button, HeaderMenu, toast, tokens } from '../../components/index'
import { useConfirm } from '../../components/shared/useConfirm'
import { useGo } from '../../components/shared/useGo'
import { useServerAction } from '../../lib/connection/useServerAction'
import { copyAsking } from '../../lib/copiedToast'
import { unitDisplayName } from '../../lib/entities/unitDisplayName'
import { buildEntityExport } from '../../lib/export/buildExportBundle'
import { downloadJson, exportFileName } from '../../lib/export/downloadJson'
import { runWrite } from '../../lib/runWrite'
import { useOpenedOnce } from '../../lib/useOpenedOnce'
import { buildExportCopy } from '../../messages/build-export'
import { buildSheetCopy } from '../../messages/build-sheet'
import { askToBoard } from '../../play/boardIntent.model'
import { LIVE_SHEET_MANUAL } from '../../replica/provenance'
import { useSync } from '../../replica/syncContext'
import { useUnits } from '../../replica/units'
import { exportToFoundry } from '../export/exportToFoundry.model'
import { ShareStatusDialog } from '../sharing/ShareStatusDialog'
import type { MoveSubject } from '../shelves/MoveToGameDialog'
import type { SoftLinkStore } from '../wiring/useSoftLinks'
import { CrawlerLiveSheet } from './CrawlerLiveSheet'
import { logDefaults } from './changeLog.model'
import type { EntityLookup } from './composition.model'
import { resolveSheetComposition } from './composition.model'
import type { LiveSheetSegment } from './LiveSheet'
import { MechLiveSheet } from './MechLiveSheet'
import { typeNameOnArrival } from './nameOnArrival.model'
import { PilotLiveSheet } from './PilotLiveSheet'
import { usePrinting } from './printing.model'
import { SheetFallback } from './SheetFallback'
import { SheetLog } from './SheetLog'
import { SheetModeToggle } from './SheetModeToggle'
import { sheetDeleteItem } from './sheetDelete.model'
import { useSheetMode } from './sheetMode.model'
import { undoMenuItems, useSheetUndo } from './sheetUndo.model'
import type { SheetBand, SheetPatch, WithheldUnit } from './sheetViewProps.model'
import { leaveSheet } from './undoToast.model'
import type { OwnerOf } from './unitOwners.model'

// Each opens from the ⋯ menu, so each is a chunk of its own, fetched on the
// first opening (`useOpenedOnce`): a sheet nobody opens them on never carries them.
const SavePatternDialog = lazy(() =>
  import('../mech/Pattern/SavePatternDialog').then((m) => ({ default: m.SavePatternDialog }))
)
const SheetMove = lazy(() => import('./SheetMove').then((m) => ({ default: m.SheetMove })))

/**
 * The sheet's own entity, resolved with its kind as a discriminant so the
 * per-kind dispatch below narrows without casts.
 */
type ResolvedSheetEntity =
  | { kind: 'pilot'; entity: Pilot }
  | { kind: 'mech'; entity: Mech }
  | { kind: 'crawler'; entity: Crawler }

function resolveSheetEntity(
  lookup: EntityLookup,
  kind: SheetKind,
  id: string
): ResolvedSheetEntity | null {
  const entity = lookup.get(kind, id)
  // `lookup.get` returns the record of the kind it is asked for; TS cannot
  // correlate the two across the union, so the pair is asserted once here.
  return entity === null ? null : ({ kind, entity } as ResolvedSheetEntity)
}

type SheetProps = {
  kind: SheetKind
  id: string
  /** Injectable entity lookup for testing; the live store when omitted. */
  entityStore?: EntityLookup
  /** Injectable soft-link snapshot for testing; the live store when omitted. */
  softLinkStore?: SoftLinkStore
  /** Injectable store hook (writes); the real Zustand store when omitted. */
  store?: UnitsStore
  /**
   * Hides Share + disables all stat editing (a sheet the viewer cannot write:
   * the public sheet, a crewmate's sheet in a Game, a Starter Set template).
   *
   * This is the *caller's* declaration that the sheet is a read-only rendering.
   * Connectivity read-only is resolved separately, from `useSync()`, and
   * ORs into the same downstream `readOnly` — the two reasons are different but
   * the affordances they withdraw are identical.
   */
  readOnly?: boolean
  /**
   * The viewer may not write the Game's crawler: a player, whose crawler the
   * Mediator keeps (ADR-038 §5). Only the server knows the viewer's role, so
   * `SheetView` decides; the crawler-side cargo moves and scrap draws on a
   * pilot's or mech's own sheet close, and nothing else does.
   */
  crawlerReadOnly?: boolean
  /**
   * Where the not-found state's exit link goes. Defaults to the Shelves. The
   * sheet itself has no back link (the band starts the page).
   *
   * A sheet reached from a Game's crew list belongs to that game for the length
   * of the visit, and sending its exit link to the personal Shelves would strand
   * the viewer one surface away from the crew they were reading.
   */
  back?: { href: string; label: string }
  /**
   * Pilot ability refs to use instead of the composition's.
   *
   * A read-only sheet (the public sheet, `PublicSheet.tsx`) shows a LIVE
   * INSTANCE but carries a private read-only store with no pilot record and no
   * soft-links, so the composition resolves `pilot: null` — and pilot-sourced
   * contributions (Beefcake's +3+X Max SP and +6 Cargo, ADR-029) would silently
   * vanish, making a shared mech read lower than the same mech on its owner's
   * sheet.
   *
   * The public-sheet query resolves the refs server-side, and this passes them
   * in explicitly rather than fabricating a pilot record — a synthetic pilot
   * would surface in the Related units rail as a unit that was never shared.
   */
  pilotAbilities?: string[]
  /**
   * Entities the viewer may read but not edit — a Game's crewmates, from
   * `useGameListing` (`readOnlySheetStore.model.ts`). Related units the store does not
   * hold resolve through it, so your crawler lists its whole crew and your
   * pilot shows the crewmate's mech flying them. Nothing on the sheet writes to
   * what only this holds (`holds` in `sheetViewProps.model.ts`).
   */
  others?: EntityLookup
  /** Where a linked unit's View goes; the live sheet route when omitted. */
  hrefFor?: (kind: EntityRef['type'], id: string) => string | undefined
  /** Related units to name without reading — a public sheet's private assignments. */
  withheld?: readonly WithheldUnit[]
  /** Controls on the band (the Starter Set's "Make a copy"). */
  bandActions?: ReactNode
  /** The Game the unit is in, named and linked on its band. */
  game?: SheetBand['game']
  /** Who holds each unit in the Game: the owner chips on its Related units. */
  ownerOf?: OwnerOf
}

const NONE_WITHHELD: readonly WithheldUnit[] = []

/** The bar's trailing cluster: Play, Share (while this sheet can write) and ⋯. */
const ACTIONS = {
  alignItems: 'center',
  display: 'flex',
  gap: tokens.space[8],
} satisfies CSSProperties

export function Sheet({
  kind,
  id,
  entityStore,
  softLinkStore,
  store = useUnits,
  readOnly: readOnlyProp = false,
  crawlerReadOnly = false,
  back = { href: '/', label: buildSheetCopy('trainingBay') },
  pilotAbilities,
  others,
  hrefFor = sheetPath,
  withheld = NONE_WITHHELD,
  ownerOf,
  bandActions,
  game,
}: SheetProps) {
  const storeState = store()
  const [changeLogOpen, setChangeLogOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [savePatternOpen, setSavePatternOpen] = useState(false)
  const [moving, setMoving] = useState<MoveSubject | null>(null)
  const savePatternMounted = useOpenedOnce(savePatternOpen)
  const go = useGo()
  // An Undo stays with its sheet (r3 B3): leaving takes the sheet's lines down.
  // A read-only rendering (Play's sheet pane, a public sheet) raised none, and
  // Play's own lines about the same unit are not this sheet's to take.
  useEffect(() => (readOnlyProp ? undefined : () => leaveSheet(id)), [id, readOnlyProp])
  // A menu row has no line of its own, so a failed export is a toast.
  const exportOne = useServerAction(
    async (name: string) => {
      const bundle = await buildEntityExport(kind, id, useUnits.getState())
      downloadJson(exportFileName(kind, name), bundle)
    },
    { failure: buildSheetCopy('exportFailed'), toastId: 'sheet-export' }
  )
  // The menu's confirms (a move, a copy, a delete). Owned here, not by the
  // menu, which closes on the press that asks.
  const { confirm, dialog: confirmDialog } = useConfirm()
  const { canWrite, canEditOwn = canWrite, status } = useSync()
  // Read | Edit (`sheetMode.model.ts`): the route's choice, or always writable when
  // nothing provides one (a test).
  const sheetMode = useSheetMode()
  // Paper is always the Read view, whichever tab is up (r4 E9).
  const printing = usePrinting()
  const editing = !printing && (sheetMode === null || sheetMode.editing)

  // Signed in and offline: a pilot or mech edit waits in the outbox (ADR-063),
  // but a crawler is the crew's and the server refuses it (ADR-030 §1), so its
  // edit affordances are withdrawn rather than each throwing on click.
  //
  // `syncing` is excluded on purpose. It is the sub-second initial handshake,
  // and folding it in here would make every signed-in load flash a read-only
  // sheet — which reads as a bug far more loudly than it reads as honesty. A
  // write attempted inside that window is still refused, and `runWrite` says so.
  //
  // This is orthogonal to ADR-021's surface taxonomy: it withdraws Free Edit for
  // a connectivity reason, and imposes no lifecycle enforcement on what remains.
  const writesBlocked = !(kind === 'crawler' ? canWrite : canEditOwn) && status !== 'syncing'
  // Read is the printed sheet: every edit affordance withdrawn, exactly as on
  // a sheet the viewer cannot write, until Edit is pressed.
  const readOnly = readOnlyProp || writesBlocked || !editing

  const own: EntityLookup = entityStore ?? {
    get: (type, entityId) => storeState.get(type, entityId),
  }
  const lookup: EntityLookup = others
    ? { get: (type, entityId) => own.get(type, entityId) ?? others.get(type, entityId) }
    : own
  const holds = (type: EntityRef['type'], entityId: string) => own.get(type, entityId) !== null
  const links = softLinkStore ? softLinkStore.softLinks : storeState.softLinks

  const linked = resolveSheetComposition({
    kind,
    id,
    links,
    store: lookup,
  })
  // A crawler's Hold trades cargo with its first docked mech, so that has to be
  // one this sheet can write — a crewmate's mech docked alongside is listed on
  // the rail, never offered as a transfer target.
  const composition =
    kind === 'crawler' && others
      ? { ...linked, mech: linked.crawlerMechs.find((m) => holds('mech', m.id)) ?? null }
      : linked
  const resolved = resolveSheetEntity(own, kind, id)
  // What an absent number stood for: the Change Log's reading, and Undo's.
  const defaults = !resolved
    ? {}
    : logDefaults(
        resolved.kind === 'pilot'
          ? { ...resolved, crawler: composition.crawler }
          : resolved.kind === 'mech'
            ? { ...resolved, pilotAbilities: pilotAbilities ?? composition.pilot?.abilities }
            : resolved
      )
  const undo = useSheetUndo({
    kind,
    id,
    gameId: resolved?.entity.gameId ?? null,
    storeState,
    defaults,
    blocked: readOnlyProp || writesBlocked || !resolved,
  })

  if (!resolved) {
    return <SheetFallback kind={kind} status="missing" back={back} />
  }

  const { entity } = resolved
  const wired = composition.mode === 'wired'
  // Top-bar trailing actions (app-bar right group, design source
  // clean-pilot.html `.bar-actions`): Share stays inline; Print,
  // Export and the container control tuck into the "⋯" overflow at every width — the app
  // bar's priority row is just Share + overflow.
  // Read | Edit is the band's (`sheetMode.model.ts`): Read withdraws every write
  // affordance; Edit gives back the unified edit language (in-place fields,
  // collection add/remove, live pips).
  // The sheet's "⋯" is the Training Bay's menu for the same unit (R62: a
  // unit's acts ride its ⋯): rows, not stacked buttons. Print is the print
  // stylesheet's paper layout (`styles/build/print.css`; "Save as PDF" in the
  // browser's dialog covers the PDF ask). The reads (Print, the exports, the
  // Change Log) stay while a write could not land; the writes need one.
  const writable = (run: () => void): (() => void) | undefined => (writesBlocked ? undefined : run)
  const inGame = typeof entity.gameId === 'string'
  const foundry =
    resolved.kind === 'pilot'
      ? () =>
          exportToFoundry({ kind: 'pilot', entity: resolved.entity, crawler: composition.crawler })
      : resolved.kind === 'mech'
        ? () =>
            exportToFoundry({
              kind: 'mech',
              entity: resolved.entity,
              pilotAbilities: pilotAbilities ?? composition.pilot?.abilities,
            })
        : undefined
  // A pilot goes by its callsign in the menu, its toasts and its file (r8 F1).
  const shownName = unitDisplayName(entity)
  const exportFlown = resolved.kind === 'pilot' ? composition.mech?.name : undefined
  const menu: HeaderMenuItem[][] = [
    [
      { id: 'print', label: buildSheetCopy('print'), onSelect: () => window.print() },
      {
        id: 'export',
        // A pilot's export takes the Mech they fly, and says so (r6 E17).
        label: exportFlown
          ? buildExportCopy('exportWith', { name: shownName, mech: exportFlown })
          : buildExportCopy('export'),
        onSelect: () => {
          void exportOne.run(shownName).then((result) => {
            if (result.ok)
              toast.success(
                exportFlown
                  ? buildExportCopy('exportedWith', { name: shownName, mech: exportFlown })
                  : buildExportCopy('exported', { name: shownName })
              )
          })
        },
      },
      ...(foundry
        ? [{ id: 'foundry', label: buildExportCopy('exportToFoundry'), onSelect: foundry }]
        : []),
      // The per-entity Change Log (provenance) opens from the menu, never
      // inline on the sheet body (ADR-022).
      {
        id: 'change-log',
        label: buildSheetCopy('changeLog'),
        onSelect: () => setChangeLogOpen(true),
      },
      ...undoMenuItems(undo, writesBlocked || status !== 'live'),
    ],
    [
      {
        id: 'move',
        label: buildSheetCopy('moveToAGame'),
        // Moves need the server's list of Games.
        onSelect:
          !writesBlocked && status === 'live'
            ? () => setMoving({ type: kind, id, entity })
            : undefined,
      },
      {
        id: 'copy',
        label: buildSheetCopy('makeACopy'),
        // A copy only adds: it runs at once, and its notice opens it. A
        // pilot with a mech is asked whether the mech comes too. A Mech's
        // copy opens at once, its name selected for typing, and the notice
        // leads back (r7 G4).
        onSelect: writable(
          () =>
            void copyAsking(confirm, kind, shownName, entity, go, {
              units: storeState,
              ...(kind === 'mech' && { openCopy: true, landed: typeNameOnArrival }),
            })
        ),
      },
      // A mech saves as a pattern in a dialog over its sheet.
      ...(kind === 'mech'
        ? [
            {
              id: 'pattern',
              label: buildSheetCopy('saveAsPattern'),
              onSelect: writable(() => setSavePatternOpen(true)),
            },
          ]
        : []),
    ],
    [
      sheetDeleteItem(
        { kind, id, name: shownName, inGame },
        storeState,
        confirm,
        () => go(back.href),
        writable
      ),
    ],
  ]
  // The sheet's Play mode (ADR-066): a pilot's own Play, in its Game or solo;
  // a mech's goes through the pilot assigned to it, when this session holds
  // that pilot (Play runs a pilot, the mech optional). Signed out there is no
  // Play.
  const playPilot =
    resolved.kind === 'pilot'
      ? resolved.entity
      : resolved.kind === 'mech' && composition.pilot && holds('pilot', composition.pilot.id)
        ? composition.pilot
        : null
  const play =
    playPilot && status !== 'signedOut'
      ? {
          name: unitDisplayName(playPilot),
          gameId: playPilot.gameId ?? null,
          onPlay: () => {
            // From a Mech's sheet, Play opens boarded in it (r6 A10).
            if (resolved.kind === 'mech') askToBoard(playPilot.id, resolved.entity.id)
            go(cockpitPath(playPilot.id))
          },
        }
      : undefined
  // Gated on the PROP, not the resolved `readOnly`: Print, Export and the Change
  // Log are reads, and a disconnected player has more reason to want a local
  // export, not less. Only Share goes — switching the public sheet on or off is
  // a write to a server this session cannot reach — and the bar's sync badge
  // says why.
  //
  // Share opens a dialog OVER this sheet rather than navigating to a share
  // screen. That screen's whole left half was a preview of the sheet you were
  // one click away from; standing on the real thing is a better preview than any
  // component could be, and it cannot disagree with what the recipient sees.
  // See ShareStatusDialog's header.
  const actions = !readOnlyProp ? (
    <div style={ACTIONS}>
      {!writesBlocked && (
        <Button
          aria-label={buildSheetCopy('shareThis', { kind })}
          onClick={() => setShareOpen(true)}
          className="su-page-action"
        >
          {buildSheetCopy('share')}
        </Button>
      )}
      <HeaderMenu
        variant="overflow"
        size="compact"
        className="su-page-action"
        trigger={null}
        label={buildSheetCopy('moreActions')}
        sections={menu}
        onOpenChange={(open) => {
          if (open && !writesBlocked && status === 'live') void undo.look()
        }}
      />
    </div>
  ) : undefined

  // Mobile segmented Pilot/Mech/Crawler switch — wired pilot and mech sheets
  // only; each present counterpart gets a segment, the viewed kind is active.
  // A counterpart with nowhere to go (`hrefFor` → undefined) gets no segment.
  // A crawler has none: it homes a whole crew, many pilots and mechs, so one
  // Pilot and one Mech segment (and the sticky bar's linked Minis, which read
  // the same set) misname it; its Related units list them all.
  let segments: LiveSheetSegment[] | undefined
  if (wired && kind !== 'crawler') {
    segments = []
    const counterparts = [
      { key: 'pilot', label: buildSheetCopy('pilot'), unit: composition.pilot },
      { key: 'mech', label: buildSheetCopy('mech'), unit: composition.mech },
      { key: 'crawler', label: buildSheetCopy('crawler'), unit: composition.crawler },
    ] as const
    for (const { key, label, unit } of counterparts) {
      const href = unit ? hrefFor(key, unit.id) : undefined
      if (unit && href !== undefined) {
        const name = unitDisplayName(unit)
        segments.push({ key, label, name, id: unit.id, href, active: kind === key })
      }
    }
  }

  /**
   * Persist a partial patch on the sheet's own entity (fire-and-forget).
   * The updater form receives the FRESHEST store record so array edits don't
   * race the async store.update round-trip (see SheetPatch docs).
   */
  const patch: SheetPatch = (input) => {
    const fields = typeof input === 'function' ? input(storeState.get(kind, id) ?? entity) : input
    // `runWrite`, not `void`: the store refuses a write whose backend is blocked,
    // and a bare `void` on that turns a refusal into an unhandled rejection and a
    // control that visibly does nothing.
    runWrite(() => storeState.update(kind, id, fields, LIVE_SHEET_MANUAL))
  }

  // The band: the type stamps' provenance, and Read | Edit | Play. Read | Edit
  // only where the viewer may write: a read-only sheet (`readOnlyProp`: the
  // Starter Set's, a crewmate's, a public one) has nothing to switch to — a
  // disabled Edit was a control that could only say no. Play wherever there is
  // a pilot of yours to play.
  const editable = sheetMode !== null && !readOnlyProp && !writesBlocked
  const modeToggle =
    editable || (play && !readOnlyProp) ? (
      <SheetModeToggle
        mode={editable ? sheetMode : null}
        kind={kind}
        play={readOnlyProp ? undefined : play}
      />
    ) : null
  const band: SheetBand = {
    game,
    // The Play tab is the door; no line under it repeats it (r6 C4).
    actions:
      modeToggle === null && bandActions === undefined ? undefined : (
        <>
          {modeToggle}
          {bandActions}
        </>
      ),
  }

  const common = {
    band,
    composition,
    actions,
    segments,
    editable: !readOnly,
    readOnly,
    // Read still writes session state.
    liveInRead: !readOnlyProp && !writesBlocked,
    ownerOf,
    crawlerReadOnly,
    store,
    storeState,
    holds,
    hrefFor,
    withheld,
    patch,
  }

  const sheetView =
    resolved.kind === 'pilot' ? (
      <PilotLiveSheet pilot={resolved.entity} {...common} />
    ) : resolved.kind === 'mech' ? (
      <MechLiveSheet mech={resolved.entity} pilotAbilities={pilotAbilities} {...common} />
    ) : (
      <CrawlerLiveSheet
        crawler={resolved.entity}
        liveCondition={!readOnlyProp && !writesBlocked}
        {...common}
      />
    )

  // The Change Log, as its drawer and as the sheet's Log page (where the viewer may write).
  const log = {
    entityType: kind,
    entityId: id,
    defaults,
    onRestore: writesBlocked ? undefined : undo.reverse,
  }

  return (
    <>
      <SheetLog
        log={readOnlyProp ? null : log}
        name={shownName}
        open={changeLogOpen}
        onOpenChange={setChangeLogOpen}
      >
        {sheetView}
      </SheetLog>
      {!readOnlyProp && (
        <>
          {/*
            Mounted here, beside the Change Log, for the same reason: the dialog
            must outlive the control that opens it. Its contents (and the
            public-sheet query inside them) render only while it is open, so an
            always-mounted dialog costs nothing on a sheet nobody shares.
          */}
          <ShareStatusDialog
            kind={kind}
            id={id}
            name={shownName}
            gameId={entity.gameId ?? null}
            open={shareOpen}
            onOpenChange={setShareOpen}
          />
          {resolved.kind === 'mech' && savePatternMounted && (
            <Suspense fallback={null}>
              <SavePatternDialog
                source={resolved.entity}
                open={savePatternOpen}
                onOpenChange={setSavePatternOpen}
              />
            </Suspense>
          )}
          {moving && status === 'live' && (
            <Suspense fallback={null}>
              <SheetMove subject={moving} onClose={() => setMoving(null)} confirm={confirm} />
            </Suspense>
          )}
          {confirmDialog}
        </>
      )}
    </>
  )
}
