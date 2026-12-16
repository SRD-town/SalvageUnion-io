/** The words of apps/web/src/play/games/GameKith.tsx around the kit's Kith section (ADR-070). */

import { messages } from './define'

export const playKithCopy = messages({
  kith: 'Kith.town',
  poweredByKith: 'Powered by Kith.town',
  kithCantBeReached:
    'This Game is run on Kith.town, which shows its table to those seated there. Kith.town may also be away just now; the Game plays on without it.',
  hide: 'Hide the Kith.town section',
  show: 'Show the Kith.town section',
  hiddenKith:
    'You hid the Kith.town section, for everyone in this Game. Kith.town still keeps its schedule and recaps.',
  offKith: 'Its Mediator took this Game off Kith.town. It plays on here alone.',
  hideDidNotLand: 'That did not save. Try again.',
  answerDidNotLand: 'Your answer did not reach Kith.town. Try again.',
})
