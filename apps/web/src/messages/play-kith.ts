/** The words of apps/web/src/play/games/GameKith.tsx: a Game run on Kith (ADR-070). */

import { messages } from './define'

export const playKithCopy = messages({
  kith: 'Kith',
  poweredByKith: 'Powered by kith.town',
  kithCantBeReached:
    'This Game is run on Kith, which shows its table to those seated there. Kith may also be away just now; the Game plays on without it.',
  runItOnKith:
    'Run this Game’s schedule on Kith: paste the address of a table you run on kith.town, and its sessions, answers, recaps and Discord channel come with it.',
  kithTableAddress: 'Kith table address',
  link: 'Link',
  unlink: 'Unlink',
  linkDidNotLand: 'The Kith table could not be linked. Try again.',
  answerDidNotLand: 'Your answer did not reach Kith. Try again.',
  noSessionScheduled: 'No session is scheduled yet.',
  nextSession: 'Next session: {when}.',
  tally: '{in} in, {maybe} maybe, {out} out.',
  yourAnswer: 'Your answer',
  in: 'In',
  maybe: 'Maybe',
  out: 'Out',
  recapOf: 'Recap of the session on {when}',
  sessionOn: 'Session on {when}',
})
