/** The words of apps/web/src/play/games/GameKith.tsx around the kit's Kith section (ADR-070). */

import { messages } from './define'

export const playKithCopy = messages({
  kith: 'Kith.town',
  poweredByKith: 'Powered by Kith.town',
  kithCantBeReached:
    'This Game is run on Kith.town, which shows its table to those seated there. Kith.town may also be away just now; the Game plays on without it.',
  unlink: 'Stop running it on Kith.town',
  unlinking: 'Taking it off Kith.town…',
  unlinkTitle: 'Stop running this Game on Kith.town?',
  unlinkBody:
    'Kith.town stops running it, and this page stops showing anything from there; whatever Kith.town already keeps for it stays there. The Game itself, its crew and its play stay here.',
  unlinkUndo: 'This can’t be undone from here: the Game stays off Kith.town for good.',
  offKith: 'Its Mediator took this Game off Kith.town. It plays on here alone.',
  unlinkDidNotLand: 'The Game could not be taken off Kith.town. Try again.',
  answerDidNotLand: 'Your answer did not reach Kith.town. Try again.',
})
