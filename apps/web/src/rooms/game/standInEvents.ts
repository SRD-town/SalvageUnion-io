import type { GameActName } from './acts'
import type { Stored } from './eventLines'
import { namesOf } from './eventLines'
import type { EventsBefore, TableEvent } from './events'
import { GameEvents } from './events'
import { standsIn } from './standsIn'
import type { GameStore } from './store'
import type { GameUnits } from './units'

/**
 * The table's events, where each line a Mediator writes standing in for an
 * away player (ADR-069, `standsIn`) says for whom ("Pickle boards Mule · Sam
 * for Alex") and names them (`standIn`). A line is theirs by its unit: a
 * vital's line by the unit it changed, a seat's by its pilot. A merged
 * repeat keeps it (`mergeLine`).
 */
export class StandInEvents extends GameEvents {
  constructor(
    private readonly rows: GameStore,
    private readonly units: GameUnits,
    newId: () => string
  ) {
    super(rows, newId)
  }

  override after(
    actor: string,
    name: GameActName,
    args: unknown,
    value: unknown,
    before: EventsBefore,
    at: number
  ): TableEvent[] {
    const events = super.after(actor, name, args, value, before, at)
    if (this.rows.member(actor)?.mediator !== true) return events
    const seatOf = (args as { pilotId?: unknown } | undefined)?.pilotId
    // Ending a turn answers the pilot whose turn it was.
    const said = name === 'scenes.endTurn' ? value : seatOf
    const actPilot =
      (SEAT_ACTS.has(name) || name === 'scenes.endTurn') && typeof said === 'string' ? said : null
    const names = namesOf(this.rows)
    return events.map((event) => {
      const row = this.rows.rows('select after from change_log where id = ?', event._id)[0]
      if (row === undefined) return event
      const stored = JSON.parse(String(row.after)) as Stored
      if (stored.standIn !== undefined) return { ...event, standIn: stored.standIn.userId }
      const unitId = vitalUnit(stored) ?? actPilot
      const unit = unitId === null ? null : this.rows.unit(unitId)
      if (unit === null || unit.ownerId === null) return event
      if (!standsIn(this.rows, this.units.here, actor, unit)) return event
      const suffix = ` · ${names(actor)?.name ?? 'A member'} for ${names(unit.ownerId)?.name ?? 'a member'}`
      const next: Stored = {
        ...stored,
        text: `${stored.text}${suffix}`,
        standIn: { userId: unit.ownerId, said: suffix },
      }
      this.rows.rows(
        'update change_log set after = ? where id = ?',
        JSON.stringify(next),
        event._id
      )
      return { ...event, text: next.text, standIn: unit.ownerId }
    })
  }
}

/** The acts whose lines are about the pilot they name (`pilotId`). */
const SEAT_ACTS: ReadonlySet<GameActName> = new Set<GameActName>([
  'seats.board',
  'seats.dismount',
  'seats.eject',
  'seats.toggleEffect',
  'seats.setResolving',
  'downtime.moveScrap',
  'salvageAreas.spend',
])

/** The unit a vital's line changed: its key is `v:<unit id>:<field>`. */
function vitalUnit(stored: Stored): string | null {
  const key = stored.vital === undefined ? undefined : (stored.key ?? stored.ends)
  const match = key === undefined ? null : /^v:(.+):[^:]+$/.exec(key)
  return match?.[1] ?? null
}
