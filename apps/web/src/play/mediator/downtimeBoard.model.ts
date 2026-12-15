/**
 * downtimeBoard.model — the Mediator's Crew board's reading (`DowntimeBoard`):
 * where one pilot is with one Downtime step, the book's step groups, and each
 * step's short name for a column head.
 */

import { mediatorCopy } from '../../messages/play-mediator'

/** Where a pilot is with a step. */
export type DowntimeCell = 'done' | 'paid' | 'unpaid' | 'skipped' | 'working' | 'away' | 'ahead'

/**
 * One cell: a step behind the table is done when the pilot's step op is in,
 * and Upkeep (a seat-free step, the crew's one payment) is Paid or Unpaid for
 * everyone, read as any other step when there is no crawler to pay for; the
 * step the table is on is done, being worked, or waiting on someone away; a
 * step ahead is empty.
 */
export function boardCell(input: {
  step: number
  current: number
  /** The steps this pilot took this Downtime. */
  taken: readonly number[]
  /** This seat is done with the current step (`seatDone`). */
  doneNow: boolean
  present: boolean
  seatFree: boolean
  upkeepSpent: boolean
  /** There is upkeep to pay: the Game has a crawler. */
  upkeepDue: boolean
}): DowntimeCell {
  const { step, current, taken, doneNow, present, seatFree, upkeepSpent, upkeepDue } = input
  if (step > current) return 'ahead'
  // The crew's one payment (r6 D2): every seat is done with it; what it says is the payment.
  if (seatFree && upkeepSpent) return 'paid'
  if (seatFree && upkeepDue) return 'unpaid'
  if (taken.includes(step)) return 'done'
  if (step < current) return 'skipped'
  if (doneNow) return 'done'
  return present ? 'working' : 'away'
}

/**
 * The book's groups over the steps (a step's `section` opens one: Post-Session,
 * Pre-Session), each with how many steps it spans; one unnamed group when the
 * guide names none.
 */
export function groupsOf(
  steps: readonly { name: string; section?: string | undefined }[]
): { label: string; span: number }[] {
  const groups: { label: string; span: number }[] = []
  for (const step of steps) {
    const last = groups.at(-1)
    if (step.section !== undefined || last === undefined) {
      groups.push({ label: step.section ?? '', span: 1 })
    } else {
      last.span += 1
    }
  }
  return groups
}

/** The column head's short name: the book's step in a word ("Restore"), else its full name. */
export function shortStepName(name: string): string {
  return SHORT[name]?.() ?? name
}

/** The ten guide steps' short names (Core Book p.227-228). */
const SHORT: Readonly<Record<string, () => string>> = {
  'Tally Salvage': () => mediatorCopy('stepShortTally'),
  'Upkeep & Upgrade': () => mediatorCopy('stepShortUpkeep'),
  'Restore your Mech & Pilot': () => mediatorCopy('stepShortRestore'),
  Trade: () => mediatorCopy('stepShortTrade'),
  'Craft Mech Chassis, Systems, and Modules': () => mediatorCopy('stepShortCraft'),
  'Customise your Mech': () => mediatorCopy('stepShortCustomise'),
  'Train your Pilot': () => mediatorCopy('stepShortTrain'),
  'Obtain Pilot Equipment': () => mediatorCopy('stepShortEquipment'),
  'Gather Cantina Rumours': () => mediatorCopy('stepShortRumours'),
  'Prepare for the next Salvage Run': () => mediatorCopy('stepShortPrepare'),
}
