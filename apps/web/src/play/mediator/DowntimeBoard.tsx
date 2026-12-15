/**
 * DowntimeBoard — the Mediator's Crew board (owner's pick, Dec 2026): the
 * whole Downtime at a glance, a row per pilot and a column per guide step,
 * named and grouped as the book groups them (Post-Session, Pre-Session,
 * Core Book p.227-228). It replaces the numbered track on the Mediator's
 * screen; the player's screen keeps the track.
 *
 * Each cell says where that pilot is with that step, in words as well as
 * tone (colour is never the only signal):
 *
 *  - behind the table: Done (their step op is in, `doneStepsBy`), Paid or
 *    Unpaid on Upkeep (seat-free: the crew's one payment, r6 D2), else
 *    Skipped;
 *  - the step the table is on: Done, Working, or Away;
 *  - ahead: empty.
 *
 * A step's head is the button that puts the table on it (`onStep`, the
 * track's own press, jumps asking first); without `onStep` the heads only
 * read. An away pilot's row is dimmed (`mediator.css`), beside its Away word.
 */

import { isSeatFreeStep } from 'game-domain/rules/downtime'
import type { RefObjectGuideStep } from 'salvageunion-reference'
import { TrackStep } from '../../components/app'
import { mediatorCopy } from '../../messages/play-mediator'
import type { DowntimeCell } from './downtimeBoard.model'
import { boardCell, groupsOf, shortStepName } from './downtimeBoard.model'
import type { MediatorSeat } from './mediatorTable.model'

type DowntimeBoardProps = {
  steps: readonly RefObjectGuideStep[]
  /** The step the table is on, 0-based. */
  current: number
  seats: readonly MediatorSeat[]
  /** Every pilot's steps taken this Downtime, by pilot id. */
  doneStepsBy: Readonly<Record<string, readonly number[]>>
  /** Whether this seat is done with the current step (`seatDone`). */
  doneNow: (seat: MediatorSeat) => boolean
  upkeepSpent: boolean
  /** There is upkeep to pay: the Game has a crawler. */
  upkeepDue: boolean
  /** Put the table on a step; absent, the heads only read. */
  onStep: ((stepIndex: number) => void) | null
  canWrite: boolean
}

const WORDS: Record<DowntimeCell, () => string> = {
  done: () => mediatorCopy('done'),
  paid: () => mediatorCopy('paid'),
  unpaid: () => mediatorCopy('unpaid'),
  skipped: () => mediatorCopy('skipped'),
  working: () => mediatorCopy('working'),
  away: () => mediatorCopy('away'),
  ahead: () => '',
}

export function DowntimeBoard({
  steps,
  current,
  seats,
  doneStepsBy,
  doneNow,
  upkeepSpent,
  upkeepDue,
  onStep,
  canWrite,
}: DowntimeBoardProps) {
  const groups = groupsOf(steps)
  return (
    <div className="su-play-dt-board">
      <table>
        <caption className="su-sr-only">{mediatorCopy('crewBoard')}</caption>
        <colgroup>
          <col className="su-play-dt-board__names" />
        </colgroup>
        {groups.map((group) => (
          <colgroup key={group.label} span={group.span} />
        ))}
        <thead>
          <tr className="su-play-dt-board__groups">
            <td />
            {groups.map((group) => (
              <th key={group.label} scope="colgroup" colSpan={group.span}>
                {group.label}
              </th>
            ))}
          </tr>
          <tr>
            <td />
            {steps.map((step, i) => {
              const state = i < current ? 'past' : i === current ? 'now' : 'next'
              const label = `${mediatorCopy('stepN', { n: i + 1 })}: ${step.name}`
              return (
                <th key={step.name} scope="col" data-state={state} title={step.name}>
                  {onStep ? (
                    <TrackStep
                      className="su-play-dt-board__step"
                      aria-label={label}
                      aria-current={i === current || undefined}
                      disabled={!canWrite}
                      onClick={() => {
                        if (i !== current) onStep(i)
                      }}
                    >
                      <StepHead n={i + 1} name={shortStepName(step.name)} />
                    </TrackStep>
                  ) : (
                    <span className="su-play-dt-board__step">
                      <StepHead n={i + 1} name={shortStepName(step.name)} />
                    </span>
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {seats.map((seat) => (
            <tr
              key={seat.pilotId}
              className="su-play-dt-board__row"
              data-away={(!seat.present && !doneNow(seat)) || undefined}
            >
              <th scope="row">
                <span className="su-play-dt-board__name">{seat.name}</span>
                {seat.present ? null : (
                  <span className="su-play-dt-board__away">{mediatorCopy('away')}</span>
                )}
              </th>
              {steps.map((step, i) => {
                const cell = boardCell({
                  step: i,
                  current,
                  taken: doneStepsBy[seat.pilotId] ?? [],
                  doneNow: doneNow(seat),
                  present: seat.present,
                  seatFree: isSeatFreeStep(i),
                  upkeepSpent,
                  upkeepDue,
                })
                return (
                  <td
                    key={step.name}
                    data-cell={cell}
                    data-now={i === current || undefined}
                    aria-label={`${seat.name}, ${step.name}: ${WORDS[cell]() || mediatorCopy('notYet')}`}
                  >
                    <span className="su-play-dt-board__mark" aria-hidden="true">
                      {cellMark(cell)}
                    </span>
                    <span className="su-play-dt-board__glyph" aria-hidden="true">
                      {GLYPHS[cell]}
                    </span>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A step's head: its number, and its short name (dropped in a narrow column). */
function StepHead({ n, name }: { n: number; name: string }) {
  return (
    <>
      <span className="su-play-dt-board__n">{n}</span>{' '}
      <span className="su-play-dt-board__short">{name}</span>
    </>
  )
}

/**
 * A narrow column's mark, in place of the word (a phone's ten columns have no
 * room for one): the cell's name still says it in words.
 */
const GLYPHS: Record<DowntimeCell, string> = {
  done: '✓',
  paid: '✓',
  unpaid: '!',
  skipped: '–',
  working: '…',
  away: '○',
  ahead: '',
}

/** What a cell shows: a tick for done, otherwise its word. */
function cellMark(cell: DowntimeCell): string {
  if (cell === 'done') return '✓'
  if (cell === 'paid') return `✓ ${WORDS.paid()}`
  return WORDS[cell]()
}
