/**
 * The ONE Components V2 serialiser, from the kit (`kithtown/bot/components`):
 * a container's blocks as the JSON Discord reads. The SRD's Component Embed
 * (`componentEmbedJson`) and every bot reply (the bot's `toContainer`) are
 * written by it, so the two surfaces speak one wire format, and so do the
 * other family sites' bots and embeds.
 *
 * Pure data in, plain JSON out; no limits applied. The bot sheds a reply to
 * Discord's ceilings before it serialises (`enforceContainerLimits`), and an
 * entry card is shed to the Component Embed's budget (`discordEntryCard`).
 */
export {
  toComponentsV2,
  type V2Block,
  type V2Button,
  type V2Container,
} from 'kithtown/bot/components'
