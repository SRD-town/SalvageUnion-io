/**
 * PlayTables — the Tables section of the Cockpit's right column (play.md §8):
 * "Roll a table…" to find any roll table, the tables found, the Mediator's
 * running encounter's own (ADR-059) and the tables the Situation needs pinned
 * (`pinnedTables`), each a list of roll table Minis
 * in the Mini grid (`MiniGrid`; ruleset §1.3: Play's lists are Minis), the open table drawn by
 * the shared roll instrument (`PlayRollTable`, `RollTableInstrument`
 * underneath), and where the screen's rolls post (§9).
 *
 * Choosing a table's Mini opens it (R8: the instrument, open, its stamp the
 * one roll); the open one is the pressed toggle Mini (EDL Modes), the rest
 * dimmed beside it, and choosing it again closes it.
 *
 * Every roll goes through `recordPlayRoll`, so it lands on the Feed, the
 * Game's log and, while one is bound, the Discord channel.
 *
 * A table asked for by name (`askPlayTable`: a vital at 0's "Roll Critical
 * Damage") opens the same way, with the keyboard on its stamp, and is rolled
 * when the ask says so: the toast's one press (r5 A1).
 *
 * The open table sits directly in the column (level 1, play.md §12).
 */

import type { RosterLine } from 'game-domain/rules/encounterRoster'
import type { CSSProperties } from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import type { RefObjectTable } from 'salvageunion-reference'
import { SalvageUnionReference } from 'salvageunion-reference'
import type { OverloadTable } from 'salvageunion-reference/rules'
import { Banner } from '../components/app'
import { RollMini } from '../components/entity/forms/RollMini'
import {
  Button,
  CHAPTER_BAND_COLOR,
  MiniGrid,
  SearchField,
  Text,
  tokens,
} from '../components/index'
import { playCopy } from '../messages/play'
import { afterKit } from './afterKit.model'
import type { ChannelOwner, PlayBinding } from './channels.model'
import { readRoster } from './mediator/encounterRoster.model'
import { PlayChannelRow } from './PlayChannelRow'
import { PlayRollTable } from './PlayRollTable'
import { recordPlayRoll } from './playRolls.model'
import { usePrivateRolls } from './privateRolls.model'
import { findTables, pinnedTables } from './tables.model'
import { onPlayTableAsked } from './zeroVital.model'

const STACK = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[8],
  minWidth: 0,
} satisfies CSSProperties

type PlayTablesProps = {
  /** Downtime is running: its tables are the pinned ones. */
  downtime: boolean
  /** Which Damage and Overload tables the fight pins: a Bio-Chassis's own, or the reactor's. */
  mechTables?: OverloadTable | undefined
  /** Solo: rolls post to my own channel. */
  solo: boolean
  /** The bound channel: undefined while unknown, null when none. */
  binding: PlayBinding | null | undefined
  /** Whose channel the row is of, and whether the viewer may bind it. */
  channel?: { owner: ChannelOwner; mayBind: boolean } | undefined
  /** The Mediator's running encounter's own tables (ADR-059), above the Situation's. */
  prepared?: readonly string[] | undefined
  /**
   * The Mediator's: field a rolled encounter row's roster on the Opposition
   * (the Workshop Manual's region tables, p.270). Absent for a player.
   */
  onField?: ((lines: readonly RosterLine[]) => Promise<number>) | undefined
}

export function PlayTables({
  downtime,
  mechTables = 'reactor',
  binding,
  channel,
  prepared = [],
  onField,
}: PlayTablesProps) {
  // The Mediator's Private rolls is on: a band heads the tables (r6 B10).
  const privately = usePrivateRolls()
  const [open, setOpen] = useState<string | null>(null)
  // The row the open table last landed on, by its range key.
  const [landed, setLanded] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const findId = useId()
  // A table asked for by name (a vital at 0's "Roll Critical Damage", r4 A5)
  // opens here, and is brought on screen.
  const hostRef = useRef<HTMLDivElement>(null)
  const [asked, setAsked] = useState(0)
  // The ask that rolls as it opens: the toast's press (r5 A1), by its count.
  const [rollAsked, setRollAsked] = useState<number | null>(null)
  const count = useRef(0)
  useEffect(
    () =>
      onPlayTableAsked((name, ask) => {
        count.current += 1
        setOpen(name)
        setLanded(null)
        setAsked(count.current)
        setRollAsked(ask.roll ? count.current : null)
      }),
    []
  )
  useEffect(() => {
    if (asked === 0) return
    const shown = hostRef.current?.querySelector('.su-roll') ?? null
    // Once the kit has opened the pane's region.
    afterKit(shown, () => {
      if (shown && typeof shown.scrollIntoView === 'function')
        shown.scrollIntoView({ block: 'nearest' })
      shown?.querySelector<HTMLElement>('button:not([disabled])')?.focus()
    })
  }, [asked])
  const tables = SalvageUnionReference.RollTables.all()
  const found = findTables(
    tables.map((t) => t.name),
    query
  )
  const table = open === null ? undefined : SalvageUnionReference.RollTables.getByName(open)

  const pick = (name: string) => {
    setOpen((current) => (current === name ? null : name))
    setLanded(null)
    setQuery('')
  }
  const roster = onField && table && landed !== null ? rosterOf(table.table, landed) : []

  return (
    <div ref={hostRef} style={STACK}>
      {privately && (
        <Banner warnings={[{ severity: 'info', message: playCopy('privateRollsBand') }]} />
      )}
      <SearchField
        type="search"
        placeholder={playCopy('rollATable')}
        aria-label={playCopy('rollATable2')}
        // It controls the found list only while there is one to point at.
        aria-controls={found.length > 0 ? findId : undefined}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setQuery('')
        }}
      />
      {found.length > 0 && (
        <TableMinis
          id={findId}
          label={playCopy('tablesFound')}
          names={found}
          open={open}
          onPick={pick}
        />
      )}
      {prepared.length > 0 && (
        <TableMinis
          label={playCopy('thisEncountersTables')}
          names={prepared}
          open={open}
          onPick={pick}
        />
      )}
      <TableMinis
        label={playCopy('pinnedTables')}
        names={pinnedTables(downtime, mechTables)}
        open={open}
        onPick={pick}
      />
      {table && (
        <PlayRollTable
          key={`${table.name}:${rollAsked ?? 0}`}
          rollNow={rollAsked !== null && rollAsked === asked}
          table={table.table}
          name={table.name}
          size="mini"
          tone={CHAPTER_BAND_COLOR.rules}
          onRollResult={(text, key, dice) => {
            setLanded(key)
            recordPlayRoll({ tableName: table.name, rolls: dice, label: table.name, outcome: text })
          }}
        />
      )}
      {onField && roster.length > 0 && (
        <FieldRoster key={`${open}:${landed}`} lines={roster} onField={onField} />
      )}
      {/* Solo with nothing bound shows no channel row: there is none to follow (SB-28). */}
      {binding !== undefined && channel && !(channel.owner.kind === 'solo' && binding === null) && (
        <PlayChannelRow owner={channel.owner} binding={binding} mayBind={channel.mayBind} />
      )}
    </div>
  )
}

/** A rolled row's roster, read, when the table is an encounter table. */
function rosterOf(table: RefObjectTable, key: string): RosterLine[] {
  if (table.type !== 'encounter') return []
  const row = (table as Record<string, unknown>)[key]
  const lines =
    row && typeof row === 'object' && Array.isArray((row as { roster?: unknown }).roster)
      ? ((row as { roster: string[] }).roster ?? [])
      : []
  return readRoster(lines)
}

/** The rolled row's opposition, and the one press that fields it. */
function FieldRoster({
  lines,
  onField,
}: {
  lines: RosterLine[]
  onField: (lines: readonly RosterLine[]) => Promise<number>
}) {
  const [state, setState] = useState<'idle' | 'adding' | { added: number }>('idle')
  const fieldable = lines.some((line) => line.draw !== null)
  async function field() {
    setState('adding')
    try {
      setState({ added: await onField(lines) })
    } catch {
      setState('idle')
    }
  }
  return (
    <section aria-label={playCopy('rolledRoster')} style={STACK}>
      <ul className="su-play-roster">
        {lines.map((line) => (
          <li key={line.text}>
            {line.draw === null ? `${line.text} (${playCopy('notAnNpc')})` : line.text}
          </li>
        ))}
      </ul>
      {typeof state === 'object' ? (
        <Text variant="note" aria-live="polite">
          {playCopy('addedToTheOpposition', { added: state.added })}
        </Text>
      ) : (
        <Button
          size="compact"
          disabled={!fieldable || state === 'adding'}
          onClick={() => void field()}
        >
          {state === 'adding' ? playCopy('addingToTheOpposition') : playCopy('addToTheOpposition')}
        </Button>
      )}
    </section>
  )
}

/** A list of tables, roll table Minis in the Mini grid, the open one pressed. */
function TableMinis({
  id,
  label,
  names,
  open,
  onPick,
}: {
  id?: string
  label: string
  names: readonly string[]
  /** The open table's name, if one is. */
  open: string | null
  onPick: (name: string) => void
}) {
  return (
    <MiniGrid label={label} play className="su-play-tables" id={id}>
      {names.map((name) => (
        <li key={name} data-choice-toggle="">
          <RollMini
            name={name}
            toggle={{
              pressed: open === name,
              onToggle: () => onPick(name),
              dim: open !== null && open !== name,
            }}
          />
        </li>
      ))}
    </MiniGrid>
  )
}
