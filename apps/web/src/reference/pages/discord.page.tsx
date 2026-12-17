/**
 * `/bot` — the Discord bot landing page (`/discord` 301s here).
 *
 * The command list is the bot's own: `DISCORD_COMMANDS` is generated from the
 * registered `/su` builder (`apps/discord-bot/src/commandList.ts`), so every
 * subcommand is here under the name and description Discord shows. The
 * reference tools each get a panel with worked examples (`commandDetail`); the
 * app commands are listed under the account they need.
 */

import { PRODUCT } from 'game-domain/product'
import type { CSSProperties, ReactNode } from 'react'
import { Button, InlineRef, Slab, SlabSection, Stack } from '../../components/index'
import { borderWidth, color, font, fontSize, space } from '../../design/tokens'
import type { DiscordCommand } from '../../generated/discordCommands'
import { DISCORD_COMMANDS } from '../../generated/discordCommands'
import { DISCORD_SAMPLES } from '../../generated/discordSamples'
import { appPath } from '../../lib/appBase'
import {
  DISCORD_INSTALL_URL,
  DISCORD_USER_INSTALL_URL,
  SITE_URL,
  SRD_CRUMB,
  WEBSITE,
} from '../../lib/constants'
import {
  ASIDE,
  BOLD,
  BREAKABLE_BOLD,
  bulletList,
  ITALIC,
  inlineCode,
  PROSE_12,
  proseColumn,
} from '../../lib/docPageStyles'
import { SalvageUnionReference } from '../../lib/gameData'
import { pageTitle } from '../../lib/pageTitle'
import { pagesCopy } from '../../messages/reference-pages'
import { DiscordReply } from '../DiscordReply'
import { DocPage } from '../DocPage'
import { DocPanel } from '../DocPanel'
import type { PageModule, PageResult } from '../types'

/**
 * Both values are DERIVED, and both are built inside `page()`.
 *
 * the `noModuleScopeReferenceCall` Biome plugin forbids a module-scope `SalvageUnionReference` call —
 * it would run at import time, before the build's `preload()` bootstrap, and
 * throw "Schema not loaded".
 *
 * Derived from the data, so the table count and the lookup example never go
 * stale: the count is every roll table, and the example is a chassis that
 * exists, so the example command always answers.
 */
function buildExamples() {
  const rollTableCount = SalvageUnionReference.RollTables.all().length
  // Sorted for determinism: an unsorted `[0]` would change the page whenever
  // the data file's order changed.
  const lookupExample =
    [...SalvageUnionReference.Chassis.all()].sort((a, b) => a.name.localeCompare(b.name))[0]
      ?.name ?? 'Aegis'
  return { rollTableCount, lookupExample }
}

const TITLE = pageTitle(pagesCopy('discordBot'))
const DESCRIPTION = pagesCopy('discordDescription')

const PROSE_16 = proseColumn(space[16])
const CODE = inlineCode()
const LIST_4 = bulletList(space[4], 'margin')
const LIST_8 = bulletList(space[8], 'margin')

/** The site's search shortcut, as a key cap in prose. */
const KEY_CAP = {
  ...inlineCode(),
  borderColor: color.wkFaint,
  borderStyle: 'solid',
  borderWidth: borderWidth.hairline,
  fontFamily: font.body,
  fontSize: fontSize.chip,
  lineHeight: 'calc(1 / 0.75)',
  paddingInline: space[6],
} satisfies CSSProperties

const LEGAL = {
  color: color.wkMuted, // design-tokens-ignore(muted-note): the legal line
  fontSize: fontSize.chip,
  lineHeight: 'calc(1 / 0.75)',
  textAlign: 'center',
} satisfies CSSProperties

const ATTRIBUTION = {
  ...LEGAL,
  borderColor: color.wkFaint,
  borderStyle: 'solid',
  borderWidth: `${borderWidth.hairline} 0 0`,
  paddingTop: space[24],
} satisfies CSSProperties

const LEGAL_DOT = { color: color.wkFaint, paddingInline: space[6] } satisfies CSSProperties

/** A command as Discord's picker spells it: optional options in brackets, every option italic. */
function Usage({ command }: { command: DiscordCommand }) {
  return (
    <>
      {pagesCopy('su')} {command.name}
      {command.options.map((option) => (
        <span key={option.name} style={ITALIC}>
          {' '}
          {option.required ? option.name : `[${option.name}]`}
        </span>
      ))}
    </>
  )
}

/** The worked examples under a reference tool's panel, by subcommand. */
function commandDetail(
  name: string,
  examples: ReturnType<typeof buildExamples>
): ReactNode | undefined {
  switch (name) {
    case 'roll':
      return (
        <>
          <p>
            {pagesCopy('rollsAD20OnAny')} <code style={CODE}>{pagesCopy('table')}</code>{' '}
            {pagesCopy('emptyToRollOnThe')} <strong>{pagesCopy('coreMechanic')}</strong>{' '}
            {pagesCopy('tableTheGamesBasicD20')}
          </p>
          <p>{pagesCopy('startTypingATableName', { rollTableCount: examples.rollTableCount })}</p>
          <p>
            <strong>{pagesCopy('examples')}</strong>
          </p>
          <ul style={LIST_4}>
            <li>
              <code style={CODE}>{pagesCopy('suRoll')}</code> {pagesCopy('coreMechanicD20')}
            </li>
            <li>
              <code style={CODE}>{pagesCopy('suRollTableCriticalDamage')}</code>{' '}
              {pagesCopy('whatHappensAt0Sp')}
            </li>
            <li>
              <code style={CODE}>{pagesCopy('suRollTableGroupInitiative')}</code>{' '}
              {pagesCopy('whoActsFirst')}
            </li>
          </ul>
        </>
      )
    case 'lookup':
      return (
        <>
          <p>
            {pagesCopy('looksUpAnyEntityIn')}
            <kbd style={KEY_CAP}>{pagesCopy('cmdK')}</kbd>{' '}
            {pagesCopy('boxAutocompleteSearchesAsYou')}
          </p>
          <p>
            <strong>{pagesCopy('examples')}</strong>
          </p>
          <ul style={LIST_4}>
            <li>
              <code style={CODE}>{pagesCopy('suLookupEntityGreenLaser')}</code>
            </li>
            <li>
              <code style={CODE}>
                {pagesCopy('suLookupEntity', { lowerCase: examples.lookupExample.toLowerCase() })}
              </code>
            </li>
            <li>
              <code style={CODE}>{pagesCopy('suLookupEntityOverheat')}</code>
            </li>
          </ul>
        </>
      )
    default:
      return undefined
  }
}

function page(): PageResult {
  const examples = buildExamples()
  const reference = DISCORD_COMMANDS.filter((command) => !command.needsAccount)
  const withAccount = DISCORD_COMMANDS.filter((command) => command.needsAccount)

  return {
    meta: {
      title: TITLE,
      description: DESCRIPTION,
      structuredData: {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: pagesCopy('salvageUnionIoDiscordBot'),
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Discord',
        description: pagesCopy('rollOnSalvageUnionTables'),
        url: `${SITE_URL}/bot/`,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        isPartOf: WEBSITE,
      },
      breadcrumbs: [SRD_CRUMB, { name: pagesCopy('discordBot'), url: `${SITE_URL}/bot/` }],
    },
    children: (
      <DocPage
        title={pagesCopy('discordBot')}
        measure="48rem"
        gap={space[32]}
        // Discord's own colour, the band its page wears (R42), its install
        // button on it.
        fill={color.discord}
        sidebar={
          // What it sends: the bot's own replies, drawn from its builders,
          // in the page's sidebar.
          <Stack as="section" gap={16}>
            <Slab as="h2" label={pagesCopy('inYourServer')} />
            <DiscordReply sample={DISCORD_SAMPLES.roll} label={pagesCopy('theBotsReplyToSu')} />
            <DiscordReply sample={DISCORD_SAMPLES.lookup} label={pagesCopy('theBotsReplyToSu2')} />
          </Stack>
        }
        controls={
          // A server, or one person's own apps (Discord's user install), so
          // /su works wherever they are, the bot added there or not.
          <Stack gap={8}>
            <Button
              href={DISCORD_INSTALL_URL}
              target="_blank"
              rel="noopener noreferrer"
              variant="ink"
              size="full"
            >
              {pagesCopy('addToYourDiscordServer')}
            </Button>
            <Button
              href={DISCORD_USER_INSTALL_URL}
              target="_blank"
              rel="noopener noreferrer"
              variant="ink"
              size="full"
            >
              {pagesCopy('addToYourDiscordApps')}
            </Button>
          </Stack>
        }
      >
        {/* Overview + install */}
        <section style={PROSE_16}>
          <p>{pagesCopy('theSalvageunionIoBotBrings')}</p>
          <p>{pagesCopy('itAsksForNoServer')}</p>
        </section>

        {/* Commands: every /su subcommand, from the bot's own builder */}
        <Stack as="section" gap={24}>
          <Slab as="h2" label={pagesCopy('commands')} />

          {reference.map((command) => (
            <DocPanel key={command.name} title={`/su ${command.name}`} tone="discord">
              <p style={BREAKABLE_BOLD}>
                <code>
                  <Usage command={command} />
                </code>
              </p>
              {commandDetail(command.name, examples) ?? <p>{command.description}.</p>}
            </DocPanel>
          ))}
        </Stack>

        <SlabSection as="h2" title={pagesCopy('withYourAccount')} bodyStyle={PROSE_12} page>
          <p>
            {pagesCopy('theseReadYour')} {PRODUCT.wordmark} {pagesCopy('accountAndItsGames')}{' '}
            <InlineRef href={appPath('/')} style={BOLD}>
              {pagesCopy('signIn')}
            </InlineRef>{' '}
            {pagesCopy('withTheSameDiscordAccount')}
          </p>
          <ul style={LIST_8}>
            {withAccount.map((command) => (
              <li key={command.name}>
                <code style={CODE}>
                  <Usage command={command} />
                </code>{' '}
                — {command.description}
              </li>
            ))}
          </ul>
        </SlabSection>

        {/* Notes */}
        <SlabSection as="h2" title={pagesCopy('goodToKnow')} bodyStyle={PROSE_12} page>
          <ul style={LIST_8}>
            <li>
              {pagesCopy('typing')} <code style={CODE}>{pagesCopy('su')}</code>{' '}
              {pagesCopy('filtersDiscordsCommandPicker')}
            </li>
            <li>{pagesCopy('theBotServesTheSame')}</li>
            <li>{pagesCopy('itNeverReadsMessagesIts')}</li>
          </ul>
          <p style={ASIDE}>
            <strong>{pagesCopy('runningACampaign')}</strong> {pagesCopy('pairTheBotWithThe')}{' '}
            <InlineRef href={appPath('/')} style={BOLD}>
              {PRODUCT.build}
            </InlineRef>
            {/*
                Signed out, the app is read-only; building needs an account
                (ADR-034). Never reword this to claim building or keeping work
                without one.
              */}
            {pagesCopy('theCharacterBuilderAnd')}{' '}
            <InlineRef href={appPath('/campaigns/')} style={BOLD}>
              {PRODUCT.play}
            </InlineRef>
            {pagesCopy('theGameTableReadThe')}
          </p>
        </SlabSection>

        {/* Attribution */}
        <p style={ATTRIBUTION}>
          {pagesCopy('rollsBy')}{' '}
          <InlineRef
            href="https://randsum.dev"
            target="_blank"
            rel="noopener noreferrer"
            style={BOLD}
          >
            {pagesCopy('randsum')}
          </InlineRef>
        </p>

        {/* Legal */}
        <p style={LEGAL}>
          <InlineRef href="/bot/terms/">{pagesCopy('termsOfService')}</InlineRef>
          <span style={LEGAL_DOT}>·</span>
          <InlineRef href="/bot/privacy/">{pagesCopy('privacyPolicy')}</InlineRef>
        </p>
      </DocPage>
    ),
  }
}

export const discordPage: PageModule = {
  pattern: '/bot',
  page,
}
