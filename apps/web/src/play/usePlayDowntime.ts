/**
 * usePlayDowntime — the Downtime Play follows (play.md §3, §6): the Game
 * room's `downtime` record, or with no Game the solo seat's own in the
 * account room, through the one set of `downtime` acts, as `useSeatAt` does
 * for the seat.
 *
 * In a Game only its Mediator starts, advances and ends Downtime, so it is
 * `locked` for everyone else; the server refuses the writes whatever this
 * says. Solo, nobody else is at the table: the player runs it, and may put it
 * on any step (`setStep`); in a Game the Mediator may too (their Back). Every
 * member's Play follows the Game's through one `downtime.state` read; a
 * member is done with the step once every pilot of theirs has taken it, and
 * `games.members` names everyone the ready pips count.
 *
 * A step this pilot takes is one batch (`sendStep`): an op with a stable id
 * (`downtimeStepOpId`, ADR-063 §6) carrying what it applies to the pilot, and
 * one beside it for the mech's share, so it applies once however often the
 * screen reloads or the Mediator goes Back;
 * `doneSteps` reads them back, and the room's answer says whether this call
 * was the one that took it. The Upkeep and the Nanites are crawler ops named
 * by the run the same way (`claim`). The Mediator's own screen (no
 * pilot) takes no step. Before the first answer
 * Downtime reads as not running. Writes go through `useGuardedWrite`: refused
 * here while they cannot go (Disconnected, Outdated), never queued (ADR-030
 * §1), and a server refusal is said in its own words.
 */

import { downtimeClaimOpId, downtimeHealOpId, downtimeStepOpId } from 'game-domain/ops/downtimeStep'
import { DOWNTIME_RULINGS } from 'game-domain/rules/downtimeRulings'
import { useGuardedWrite } from '../lib/connection/useGuardedWrite'
import { sendStep } from '../replica/outbox'
import { DOWNTIME_TXN } from '../replica/provenance'
import { isSignedIn } from '../replica/sync'
import { useSync } from '../replica/syncContext'
import { useTableAct, useTableRead } from '../replica/useTable'
import type { PlayScreen } from './play.model'
import type { DowntimeView, PlayDowntime } from './situation.model'

/** Downtime with no answer yet, or none running. */
const NOT_RUNNING: DowntimeView = {
  running: false,
  stepIndex: null,
  completedBy: [],
  upkeepSpent: false,
  members: [],
}

export function usePlayDowntime(target: PlayScreen): PlayDowntime {
  const signedIn = isSignedIn(useSync().status)
  const guarded = useGuardedWrite()
  const { gameId } = target
  const { pilotId } = target
  // Where the Downtime is: the Game's room, or the solo pilot's seat in the account room.
  const place = gameId === null ? { pilotId: pilotId ?? undefined } : {}
  const readable = signedIn && (gameId !== null || pilotId !== null)

  const state = useTableRead('downtime.state', readable ? { gameId, pilotId } : 'skip')
  const members = useTableRead('games.members', signedIn && gameId !== null ? { gameId } : 'skip')
  const begin = useTableAct('downtime.begin', gameId)
  const advance = useTableAct('downtime.advance', gameId)
  const setStep = useTableAct('downtime.setStep', gameId)
  const end = useTableAct('downtime.end', gameId)
  const claim = useTableAct('downtime.claim', gameId)
  const moveScrap = useTableAct('downtime.moveScrap', gameId)
  // The room names the run (a solo one kept from Convex is named on the server).
  const run = state?.runId ?? ''

  // `state` answers null for a solo pilot no longer on the shelf: not running.
  const downtime: DowntimeView =
    state === undefined || state === null
      ? NOT_RUNNING
      : {
          running: state.stepIndex !== null,
          stepIndex: state.stepIndex,
          completedBy: state.completedBy,
          upkeepSpent: state.upkeepSpent,
          // The players the step waits on: never the Mediator, who advances it.
          members: (members ?? [])
            .filter((m) => !m.mediator)
            .map((m) => ({ userId: m.userId, displayName: m.displayName })),
          scrapMoved: state.scrapMoved ?? [],
          doneStepsBy: state.doneStepsBy,
        }
  const solo = gameId === null
  const mayMove = solo || target.mediator

  return {
    downtime,
    locked: !mayMove,
    begin: () => guarded.send(() => begin(place)),
    advance: () => guarded.send(() => advance(place)),
    pass: () => guarded.send(() => advance({ ...place, auto: true })),
    // Solo any step; in a Game the Mediator's Back.
    setStep: mayMove ? (stepIndex) => guarded.send(() => setStep({ ...place, stepIndex })) : null,
    end: () => guarded.send(() => end(place)),
    doneSteps: pilotId === null ? null : (state?.doneSteps ?? []),
    markStepDone:
      pilotId === null
        ? null
        : (stepIndex, patch, mech) =>
            guarded.ask(async () => {
              const stepOp = (unitId: string, opPatch: Record<string, unknown>) => ({
                id: downtimeStepOpId(run, unitId, stepIndex),
                unitId,
                baseSeq: null,
                at: Date.now(),
                ...DOWNTIME_TXN,
                patch: opPatch,
              })
              // A step already taken is acked again, and changes nothing:
              // the room says whether this call's step op was the one applied.
              return sendStep(
                gameId,
                stepOp(pilotId, patch),
                mech ? [stepOp(mech.id, mech.patch)] : []
              )
            }),
    // Solo only: a Game's Restore is its Mediator's to run again.
    healAgain:
      pilotId === null || !solo
        ? null
        : (stepIndex, patch) =>
            guarded.ask(async () =>
              sendStep(gameId, {
                id: downtimeHealOpId(run, pilotId, stepIndex),
                unitId: pilotId,
                baseSeq: null,
                at: Date.now(),
                ...DOWNTIME_TXN,
                patch,
              })
            ),
    // A player's for their pilot; the Mediator's for every pilot only under the other ruling (r6 D1).
    moveScrap:
      pilotId !== null || (target.mediator && DOWNTIME_RULINGS.scrapMove === 'mediator-at-upkeep')
        ? (move) => guarded.ask(async () => (await moveScrap(move)) !== null)
        : null,
    claim: (kind, crawlerId, patch) =>
      guarded.ask(async () => {
        const op = {
          id: downtimeClaimOpId(run, kind),
          unitId: crawlerId,
          baseSeq: null,
          at: Date.now(),
          ...DOWNTIME_TXN,
          patch,
        }
        return (await claim({ ...place, claim: kind, op })) === true
      }),
  }
}
