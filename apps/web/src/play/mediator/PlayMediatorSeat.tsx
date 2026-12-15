/**
 * PlayMediatorSeat — one seat at the Mediator's table (play.md §10): the pilot's Mini, one a line (ruleset §1.3: Play's lists are
 * Minis), its chips what the table needs at a glance: the mech as a relation
 * chip (C11), and only what is out of the ordinary (K19): "Away" once their
 * seat stops beating (being here is the normal state, so it says nothing),
 * the roll the Mediator asked of them and not yet rolled, and the vital
 * needing the Mediator (▲, critical). Its body
 * (N3, plain content, no entity) is who plays them ("Played by Ada", r4 B8), the mount in words, every live vital as a
 * chip, and what they are doing now.
 *
 *  - **Attention** — something needs the Mediator (`crewLines()`'s verdict):
 *    a ring in the bad hue around the seat, the flagged vital ▲ and critical,
 *    and the problem in words, so colour is never the only signal.
 *  - **Away** — their seat has stopped beating: the seat is dimmed
 *    (`mediator.css`), its Away chip says so, and the mount line is where
 *    they were last seen.
 *  - **Downtime** — the line says whether they are done with the step.
 *
 * The Mini is a toggle (EDL Modes): pressed, its name aims Propose at this
 * pilot (see the problem, propose the fix), the ring on its pill; the other
 * seats stay at full strength, since their vitals are still being read. Sheet, its chip group's last slot, opens their
 * sheet read-only over Play. Give the turn (r4 B1; "Mark up now" before) is
 * a toggle button on its own line in the body, apart from the Here badge it
 * was taken for (r2 E1): it marks whose turn it is, for every seat to read (a
 * marker only: nothing is enforced), and that player is told wherever they
 * are (`TableNotices`), where they end it themselves.
 *
 * The Pilot's HP and the Mech's SP are buttons (r8 B1), as an Opposition
 * vital's number is: pressed, the amount form opens, and Enter proposes what
 * the hit leaves, which the player accepts (surfaces.md: never applied for
 * them). Propose a change stays for anything else.
 *
 * While Downtime runs nobody is Boarded (r2 E2): a seat aboard reads "In the
 * Mech Bay".
 */

import type { CSSProperties } from 'react'
import { useState } from 'react'
import { Button, Entity, Stat, Toggle, tokens } from '../../components/index'
import { crewPair } from '../../lib/units/crewPair'
import { unitRowModel } from '../../lib/units/unitModel'
import { mediatorCopy } from '../../messages/play-mediator'
import { PlayVitalAmount } from '../PlayVitalAmount'
import { ActedMark } from './MediatorInitiative'
import { NOTE, NOTE_MUTED } from './mediatorStyles.model'
import type { MediatorSeat } from './mediatorTable.model'

const CHIPS = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[4],
} satisfies CSSProperties

const PROBLEM = { ...NOTE, fontWeight: tokens.weight.bold } satisfies CSSProperties

/** The ▲ is the one mark in the bad hue; the words stay ink. */
const MARK = { color: tokens.color.statusBad } satisfies CSSProperties

type PlayMediatorSeatProps = {
  seat: MediatorSeat
  /** Propose is aimed at this seat's pilot. */
  picked: boolean
  onPick: () => void
  onOpenSheet: () => void
  /** While Downtime runs: this seat's step line ("Step 3 · done ✓"). */
  stepLine: string | null
  /** The Mediator marked this pilot as up now. */
  upNow: boolean
  /** Mark, or unmark, this pilot as up now; absent while Play is read-only. */
  onUpNow?: () => void
  /** While Group Initiative is kept (r6 B4): whether they acted this round, and the toggle. */
  acted?: { acted: boolean; onToggle?: (() => void) | undefined } | undefined
  /** The Pilot's HP and the Mech's SP, each one press from a hit (r8 B1); absent, they read. */
  hits?: readonly SeatHit[] | undefined
  /** The table the Mediator asked this seat to roll, while it is not yet rolled (ADR-068 §4). */
  asked?: string | undefined
  /**
   * Where the Mediator plays this pilot for its away player (ADR-069): the
   * pilot's own Play. Absent while Play is read-only; shown only while away.
   */
  standInHref?: string | undefined
}

/**
 * A vital a hit can be proposed to from the seat (r8 B1): its stamp, what it
 * holds, and the proposal of what the hit leaves, which its player accepts.
 */
export type SeatHit = {
  label: 'HP' | 'SP'
  /** Whose it is, as the proposal names it: "Bonesaw", "Bonesaw's Scrapper". */
  target: string
  value: number
  max: number
  onPropose: (after: number) => void
}

export function PlayMediatorSeat({
  seat,
  picked,
  onPick,
  onOpenSheet,
  stepLine,
  upNow,
  onUpNow,
  acted,
  hits = [],
  asked,
  standInHref,
}: PlayMediatorSeatProps) {
  // The vital whose amount is being typed: one at a time.
  const [hitting, setHitting] = useState<SeatHit['label'] | null>(null)
  const open = hits.find((h) => h.label === hitting)
  const pressable = new Set(hits.map((h) => h.label))
  const away = !seat.present
  // A step line is Downtime's: there the mechs are in the Mech Bay, nobody Boarded.
  const mount =
    stepLine !== null && seat.mech?.boarded === true
      ? mediatorCopy('inTheMechBay', { mech: seat.mech.name })
      : seat.mount
  const flagged = seat.vitals.find((v) => v.attention)
  // Aboard, the seat wears their mech's tone and readings and keeps their
  // name, with a MECH chip; on foot the pilot's, with the same chip (`crewPair`).
  const pair = crewPair({
    pilot: { id: seat.pilotId, name: seat.name },
    mech: seat.mech,
    boarded: seat.mech?.boarded ?? false,
  })
  // The toggle's name opens on what it shows (WCAG 2.5.3): "Bonesaw (Pilot)",
  // aboard or on foot, then the seat's reading.
  const shown = mediatorCopy('seatShown', { name: pair.name, kind: 'Pilot' })
  const reading = seat.label.startsWith(`${seat.name}, `)
    ? seat.label.slice(seat.name.length + 2)
    : seat.label
  return (
    <li
      className="su-play-seat"
      data-seat-id={seat.pilotId}
      data-attention={seat.attention || undefined}
      data-up-now={upNow || undefined}
      data-away={away || undefined}
      data-choice-toggle=""
    >
      <Entity
        size="mini"
        context="roster"
        model={unitRowModel({ kind: pair.kind, name: pair.name })}
        // A seat's name is never cut (R56): in a narrow column its chips wrap over it.
        wholeName
        mode={{
          kind: 'select',
          role: 'toggle',
          selected: picked,
          onSelect: onPick,
          label: mediatorCopy('aimProposeHere', { label: `${shown}, ${reading}` }),
        }}
        {...(pair.relations ? { relations: [...pair.relations] } : {})}
        state={
          <>
            {/* Quiet by default (K18, K19): only the exception speaks. */}
            {away ? <Stat size="mini" label={mediatorCopy('away')} /> : null}
            {asked === undefined ? null : (
              <Stat size="mini" label={mediatorCopy('rollAsked')} value={asked} />
            )}
            {flagged ? (
              <Stat
                size="mini"
                state="critical"
                label={`▲ ${flagged.label}`}
                value={flagged.value ?? undefined}
              />
            ) : null}
          </>
        }
        controls={
          // The chip group's last slots, at the strip's Size (C1a, C8).
          <>
            {!onUpNow && upNow ? <Stat size="mini" label={mediatorCopy('upNow')} /> : null}
            {away && standInHref !== undefined ? (
              <Button
                variant="ghost"
                size="mini"
                href={standInHref}
                aria-label={mediatorCopy('standInFor', { name: seat.name })}
              >
                {mediatorCopy('standIn')}
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="mini"
              aria-label={mediatorCopy('openSSheet', { name: seat.name })}
              onClick={onOpenSheet}
            >
              {mediatorCopy('sheet')}
            </Button>
          </>
        }
        body={{
          text: false,
          children: (
            <>
              {seat.player === null ? null : (
                <p style={NOTE_MUTED}>{mediatorCopy('playedBy', { name: seat.player })}</p>
              )}
              <SeatMount mount={mount} />
              {/* The seat's vitals are its measure chips, pressable or read (C2). */}
              <div style={CHIPS} data-chip-class="measure">
                {/* A word (Down) is the head's chip alone: said once (r6 A4). */}
                {seat.vitals
                  .filter((v) => v.value !== null)
                  .map((v) =>
                    // HP and SP are one press from a hit (r8 B1): press, type, Enter.
                    pressable.has(v.label as SeatHit['label']) ? (
                      <Button
                        key={v.label}
                        size="mini"
                        variant="pencil"
                        aria-expanded={hitting === v.label}
                        aria-label={mediatorCopy('hitSeatFor', {
                          label: v.label,
                          value: v.value ?? '',
                          name: hits.find((h) => h.label === v.label)?.target ?? seat.name,
                        })}
                        onClick={() =>
                          setHitting((now) =>
                            now === v.label ? null : (v.label as SeatHit['label'])
                          )
                        }
                      >
                        <span>{v.attention ? `▲ ${v.label}` : v.label}</span> <span>{v.value}</span>
                      </Button>
                    ) : (
                      <Stat
                        key={v.label}
                        size="mini"
                        label={v.attention ? `▲ ${v.label}` : v.label}
                        value={v.value ?? undefined}
                        state={v.attention ? 'critical' : undefined}
                      />
                    )
                  )}
              </div>
              {open ? (
                <PlayVitalAmount
                  label={open.label}
                  value={open.value}
                  max={open.max}
                  onChange={(next) => open.onPropose(next)}
                  onClose={() => setHitting(null)}
                />
              ) : null}
              <SeatLine seat={seat} stepLine={stepLine} />
              {onUpNow || acted ? (
                <div style={CHIPS}>
                  {acted && (
                    <ActedMark name={seat.name} acted={acted.acted} onToggle={acted.onToggle} />
                  )}
                  {onUpNow && (
                    <Toggle
                      size="compact"
                      pressed={upNow}
                      glyph={upNow ? '✓' : undefined}
                      aria-label={mediatorCopy('upNowFor', { name: seat.name })}
                      onClick={onUpNow}
                    >
                      {upNow ? mediatorCopy('upNow') : mediatorCopy('markUpNow')}
                    </Toggle>
                  )}
                </div>
              ) : null}
            </>
          ),
        }}
      />
    </li>
  )
}

/** The mount in words ("Boarded · Buzzard", "On foot"); the mech itself is the head's relation chip. */
function SeatMount({ mount }: { mount: string }) {
  return <p style={NOTE_MUTED}>{mount}</p>
}

/** What they are doing now: the step, the roll or the problem; nothing while they are away. */
function SeatLine({ seat, stepLine }: { seat: MediatorSeat; stepLine: string | null }) {
  // Away, the head's chip says so and the mount line above says where they
  // were: nothing to add.
  if (!seat.present) return null
  return (
    <>
      {seat.problem !== null && (
        <p style={PROBLEM}>
          <span style={MARK} aria-hidden="true">
            ▲{' '}
          </span>
          {seat.problem}
        </p>
      )}
      <p role="status" style={stepLine === null ? NOTE : NOTE_MUTED}>
        {stepLine ?? seat.resolving ?? ''}
      </p>
    </>
  )
}
