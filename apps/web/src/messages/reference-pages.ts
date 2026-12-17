/** The words of apps/web/src/reference/pages: the message catalogue (ADR-054). */

import { messages } from './define'

export const pagesCopy = messages({
  signInTitle: 'Sign in',
  signUpTitle: 'Create account',
  resetPasswordTitle: 'Choose a new password',
  signInDescription: 'Your Kith.town account, for SalvageUnion.io and every Kith.town site.',
  loadout: 'Loadout',
  loadoutOf: '{name} loadout',
  sys: 'Sys',
  systemSlots: 'System Slots',
  mod: 'Mod',
  moduleSlots: 'Module Slots',
  scrap: 'Scrap',
  salvageValue: 'Salvage Value, in Scrap',
  rng: 'RNG',
  range: 'Range',
  dmg: 'DMG',
  damage: 'Damage',
  total: 'Total',
  totalAsPrinted: 'Total, as printed in the book',
  scrapByTechLevel: 'Scrap by Tech Level',
  previousGuide: 'Previous',
  nextGuide: 'Next',
  thePageYouAreLooking: 'The page you are looking for could not be found.',
  patternOf: 'Pattern of',
  aboutSalvageunionIoAnOpen:
    'About SalvageUnion.io, an open-source System Reference Document for the Salvage Union TTRPG by Leyline Press.',
  aboutTheSalvageUnionSrd: 'About the Salvage Union SRD',
  inspiredByThePilotsOf: 'Inspired by the Pilots of',
  n812Haven: '#812 Haven',
  of: 'of',
  theEldridgeCoast: 'The Eldridge Coast',
  andUnionCrawlersEverywhere: 'And Union Crawlers everywhere',
  weGetByWithA: '"We get by with a little help from our friends"',
  whatIsThis: 'What is this?',
  salvageUnion: 'Salvage Union',
  leylinePress: 'Leyline Press',
  bothAreOpenSourceAnd: 'Both are open source and contributions are welcome on',
  salvageUnionOpenGameLicence: 'Salvage Union Open Game Licence 1.0b',
  eldridgeCoastMap: 'Eldridge Coast Map',
  close: 'Close',
  shmeppyCom: 'Shmeppy.com',
  documentationForThePublicJson:
    'Documentation for the versioned public JSON API at salvageunion.io/api/v1.',
  datasetApi: 'Dataset API',
  overview: 'Overview',
  allGameDataOnSalvageunion:
    'All game data on SalvageUnion.io is available as machine-readable JSON. The API is static: every endpoint is a plain file served directly from the site. No authentication is required.',
  accessControlAllowOrigin: 'Access-Control-Allow-Origin: *',
  everyEndpointSitsUnder: 'Every endpoint sits under',
  startAtTheManifest: 'Start at the manifest:',
  tip: 'Tip:',
  versionsAndStability: 'Versions and stability',
  thisIsVersion1:
    'This is version 1. Within v1, changes only add: new schemas, new optional fields, new entities and corrected text. A field is never removed, renamed or retyped, and an entity whose slug changes keeps answering at its old URL with a redirect.',
  aBreakingChangeShips:
    'A breaking change ships as a new version at /api/v2/, served beside v1 rather than in its place.',
  theManifestGivesEachSchema:
    'The manifest gives each schema a sha256 of its data, so a client can tell what changed since it last looked without downloading everything.',
  theOlderUnversionedUrls:
    'The older, unversioned /schema/ URLs, such as {data} and {item}, keep working and serve the same files on the same terms. New code should use v1.',
  endpoints: 'Endpoints',
  theManifest: 'The manifest',
  listsEverySchema:
    'Lists every schema with its name, item count, data hash and the URLs of its data and its JSON Schema. Start here.',
  everyEntityOfASchema: 'Every entity of a schema',
  returnsTheFullDataArray:
    'Returns the full data array for a schema. Each element is a game entity.',
  example: 'Example:',
  aSchemasJsonSchema: 'A schema’s JSON Schema',
  returnsTheJsonSchemaDefinition:
    'Returns the JSON Schema definition for a schema, generated from the Zod validation schemas used in this site’s codebase. Its $id is its own URL. Useful for validating data or understanding the shape of entity objects.',
  oneEntity: 'One entity',
  usageExample: 'Usage example',
  fetchAllChassisDataIn: 'Fetch all chassis data in browser JavaScript:',
  availableSchemas: 'Available Schemas',
  theFollowingSchemaIdsAre:
    'The following schema IDs are available. Use them in the endpoint patterns above.',
  oneMoreActions:
    'One more, actions, is served whole at {path} with its schema, but has no page and no per-entity files. Systems, Modules, Equipment and Abilities list their actions by name, and each action holds its type, cost, Range, Damage and Traits.',
  schemaIds: 'Schema IDs',
  schemaId: 'Schema ID',
  name: 'Name',
  description: 'Description',
  items: 'Items',
  everyEndpointIncludesHeaders:
    'All {v1} and /schema/ endpoints include the following response headers:',
  corsPolicy: 'CORS policy',
  noPreflightRequestsAreRequired: 'No preflight requests are required for standard GET requests.',
  licensing: 'Licensing',
  salvageUnionOpenGameLicence2: 'Salvage Union Open Game Licence (OGL 1.0b)',
  not: 'not',
  privacyPolicyForTheSalvage:
    'Privacy Policy for the Salvage Union Discord bot: what it stores when you link an account, bind a channel or send feedback, what it counts, and how to remove it.',
  salvageUnionBotPrivacyPolicy: 'Salvage Union Bot — Privacy Policy',
  lastUpdated: 'Last updated: {lastUpdated}',
  shortVersionRollingAndLooking:
    'Short version: rolling and looking things up store nothing about you; we count how often each command is used, and in how many servers. If you sign in to salvageunion.io with Discord, the Bot can show your account, Games and sheets, and post Play’s rolls to a channel you bind. We store only what those features need, and you can export or delete it from Settings.',
  whatWeCollect: 'What we collect',
  rollsAndLookups: 'Rolls and lookups',
  suRoll: '/su roll',
  suLookup: '/su lookup',
  usageCounts: 'Usage counts:',
  forEveryCommandAWeekly:
    'for every command, a weekly count of how many times it was used, and the ID of each server it was used in, with when it was first and last used there. Never who ran it. These tell us how many tables the Bot serves.',
  feedback: 'Feedback',
  suFeedback: '/su feedback',
  feedbackBecomesAnIssue:
    ', and “Suggest or report” on salvageunion.io): your note is posted as a public issue on our GitHub repository, without your name or ID. Until it is posted we hold the note with your Discord user ID (or your account, from the site); once posted we delete the note’s text, and the rest within a day. We keep that day to limit how many notes one person sends.',
  yourLinkedAccount: 'Your linked account:',
  suMe: '/su me',
  suGames: '/su games',
  suSheet: '/su sheet',
  boundChannels: 'Bound channels',
  suBind: '/su bind',
  suUnbind: '/su unbind',
  rollsFromPlay: 'Rolls from Play:',
  errorDiagnostics: 'Error diagnostics',
  toKeepTheBotReliable:
    'To keep the Bot and salvageunion.io reliable, unexpected errors are logged by our hosting provider (Cloudflare). These logs can include technical details about the error and the interaction that triggered it. They are used only to diagnose and fix bugs and are retained per that provider’s standard retention.',
  thirdParties: 'Third parties',
  discord: 'Discord',
  cloudflare: 'Cloudflare',
  github: 'GitHub',
  hostsThePublicIssues: '— hosts the public issues your feedback becomes.',
  yourData: 'Your data',
  settings: 'Settings',
  contactSalvageunionIo: 'admin@salvageunion.io',
  termsOfService: 'Terms of Service',
  termsOfServiceForThe:
    'Terms of Service for the Salvage Union Discord bot — an unofficial, community reference tool for the Salvage Union TTRPG.',
  salvageUnionBotTermsOf: 'Salvage Union Bot — Terms of Service',
  byAddingOrUsingThe:
    'By adding or using the Salvage Union bot (“the Bot”) in a Discord server or via user install, you agree to these terms.',
  theService: 'The service',
  su: '/su',
  acceptableUse: 'Acceptable use',
  dontUseTheBotTo:
    'Don’t use the Bot to break Discord’s Terms of Service or Community Guidelines, to abuse or overload the service, or for any unlawful purpose. Bind a channel only where you’re allowed to post.',
  intellectualProperty: 'Intellectual property',
  salvageunionIo: 'salvageunion.io',
  liability: 'Liability',
  toTheMaximumExtentPermitted:
    'To the maximum extent permitted by law, the operators of the Bot are not liable for any damages arising from its use or unavailability.',
  contact: 'Contact',
  privacyPolicy: 'Privacy Policy',
  changelog: 'Changelog',
  about: 'About',
  pageNotFoundTitle: 'Page not found',
  discordBotTermsTitle: 'Discord Bot Terms of Service',
  githubRepository: 'GitHub repository',
  table: 'table',
  coreMechanic: 'Core Mechanic',
  startTypingATableName:
    'Start typing a table name and autocomplete suggests matches from all {rollTableCount} tables — Critical Damage, Reactor Overload, Area Salvage, NPC generators, Keepsake, Motto, and every table from the expansions. Column tables (like the NPC tables) roll two d20s: one for the column, one for the entry.',
  examples: 'Examples:',
  suRollTableCriticalDamage: '/su roll table: Critical Damage',
  suRollTableGroupInitiative: '/su roll table: Group Initiative',
  cmdK: 'Cmd\u00a0K',
  suLookupEntityGreenLaser: '/su lookup entity: green laser',
  suLookupEntity: '/su lookup entity: {lowerCase}',
  suLookupEntityOverheat: '/su lookup entity: overheat',
  rollOnSalvageUnionTables:
    'Roll on Salvage Union tables and look up any game entity without leaving your Discord server.',
  discordBot: 'Discord Bot',
  inYourServer: 'In your server',
  theBotsReplyToSu: 'The bot’s reply to /su roll',
  theBotsReplyToSu2: 'The bot’s reply to /su lookup',
  addToYourDiscordServer: 'Add to your Discord server',
  addToYourDiscordApps: 'Add to your apps',
  theSalvageunionIoBotBrings:
    'The SalvageUnion.io bot brings this reference to your table’s Discord server: roll on every Salvage Union table and look up any game entity — chassis, Systems, Modules, equipment, keywords, and more — without leaving the conversation. Results link back to the full entry on this site.',
  itAsksForNoServer:
    'It asks for no server permissions — it only ever replies to slash commands. Add it to a server, or to your own apps to use it in any server or DM. Free and with no configuration; rolling and lookups need no account.',
  commands: 'Commands',
  withYourAccount: 'With your account',
  signIn: 'Sign in',
  goodToKnow: 'Good to know',
  theBotServesTheSame:
    'The bot serves the same dataset as this site, including expansion content. It updates automatically when the reference does.',
  itNeverReadsMessagesIts:
    'It never reads messages — its only Discord capability is answering slash commands.',
  runningACampaign: 'Running a campaign?',
  randsum: 'RANDSUM',
  theCoreMechanic: 'The Core Mechanic',
  heat: 'Heat',
  mechDamage: 'Mech Damage',
  toughChoices: 'Tough Choices',
  salvaging: 'Salvaging',
  homeTitle: 'Salvage Union SRD and Character Manager',
  salvageUnionSrd: 'Salvage Union SRD',
  contents: 'Contents',
  referenceHome: 'Reference',
  referenceHomeDescription:
    'The Salvage Union rules, chapter by chapter: Pilots, Mechs, the Union Crawler, the Wasteland and the rules a table reaches for.',
  atTheTable: 'At the table',
  chapterDescription: 'The Salvage Union {chapter}, every entry by listing: {listings}.',
  ogCardRender: 'OG card render',
  searchResults: 'Search results',
  searchResultsDescription:
    'Every entry in the Salvage Union Reference that matches a search, grouped by kind.',
  homebrew: 'Homebrew',
  homebrewPatternsRow: 'Mech Patterns',
  homebrewDescription:
    'Mech patterns the Salvage Union community designed and shared: homebrew, not from the book.',
  homebrewLede:
    'Mech patterns players built in the Training Bay and shared with everyone on the Reference. They are homebrew, not the book’s: check with your Mediator before you bring one to the table. To add one of yours, make it Public, then share it with everyone on the Reference, from its Share settings.',
  starterTitle: 'Starter Set',
  starterDescription:
    'Got the Salvage Union Starter Set? Start here: the premade crew of Crawler #430 ready to copy and play, the rules for your first session, and every chapter of the Pilot’s Handbook, Parts Catalogue and Core Rulebook mapped to its page.',
  starterLede:
    'Got the box? This is your way in: the crew, ready to play, and your books, page by page.',
  starterYourCrew: 'Your crew',
  starterOpenTheBox: 'Open the box',
  starterMeetTheCrew: 'Meet the crew',
  starterMeetTheCrewBody:
    'Six premade Pilots, their Mechs and Crawler #430 ‘Tenacity’, as the sheets in your box print them.',
  starterMakeThemYours: 'Make them yours',
  starterMakeThemYoursBody:
    'Copy the whole crew into your Training Bay in one tap, crewed and docked, to play and level up.',
  starterLearnTheFirstRules: 'Learn the first rules',
  starterLearnTheFirstRulesBody:
    'The rules your first session needs, then every chapter of your books mapped to its page here.',
  starterFirstSession: 'Your first session',
  starterPilotsHandbook: 'Pilot’s Handbook',
  starterUnionCrawler: 'Pilot’s Handbook: Union Crawler',
  starterPartsCatalogue: 'Parts Catalogue',
  starterCoreRulebook: 'Core Rulebook',
  starterTheCoreMechanic: 'The Core Mechanic',
  starterEnergyPoints: 'Energy Points',
  starterDistances: 'Distances',
  starterCreatingAPilot: 'Creating a Pilot',
  starterPilotClasses: 'Pilot Classes',
  starterPilotEquipment: 'Pilot Equipment',
  starterCallsign: 'Callsign',
  starterCreatingAUnionCrawler: 'Creating a Union Crawler',
  starterCrawlerTypes: 'Crawler Types',
  starterUpkeepAndUpgrade: 'Upkeep & Upgrade',
  starterCrawlerBays: 'Crawler Bays',
  starterDowntime: 'Downtime',
  starterCreatingAMech: 'Creating a Mech',
  starterMechChassis: 'Mech Chassis',
  starterMechSystems: 'Mech Systems',
  starterMechModules: 'Mech Modules',
  starterTraits: 'Traits',
  starterKeywords: 'Keywords',
  thisIsAnUnofficialCommunity:
    'This is an unofficial, community-built System Reference Document (SRD) for',
  aPostApocalypticMech: ', a post-apocalyptic mech tabletop RPG published by',
  itProvidesASearchable:
    '. It provides a searchable, browsable reference for all game content released under the Salvage Union OGL.',
  itsAppIsTheCharacter:
    'Its app is the character builder and game manager: build Pilots, Mechs, and crawlers in the',
  thenRunThemAtThe: ', then run them at the table in your',
  withLiveSheetsYouCan:
    ', with live sheets you can share. Reading needs no account: the Starter Set and any sheet shared by link open signed out. Sign in to build, and everything you make saves to your account.',
  iAmNotTheOwner:
    'I am not the owner or publisher of this content. Salvage Union and all associated names, marks, characters, and artwork are the property of Leyline Press. Game text and mechanics are used under the',
  artworkIsNotCoveredBy:
    '. Artwork is not covered by that licence and is reproduced with the special permission of Leyline Press. This is an unofficial fan project, and is not affiliated with Leyline Press.',
  createdUsing: 'Created using',
  corsIsFullyOpen: 'CORS is fully open (',
  soYouCanFetchFrom: '), so you can fetch from any origin, including browser JavaScript.',
  everyPageOnThisSite: 'every page on this site has its data in the API. For example,',
  rendersTheHtmlIndexAnd: 'renders the HTML index, and',
  servesTheRawArray: 'serves the raw array. The same applies to individual entities:',
  isThePageAnd: 'is the page, and',
  itsData: 'its data.',
  returnsASingleEntityBy:
    'Returns a single entity by its slug. Entity slugs are lowercase, hyphen-separated versions of the entity name (e.g.,',
  becomes: 'becomes',
  slugsMatchThePageUrls: '). Slugs match the page URLs on the reference site.',
  dataReturnedByThisApi: 'Data returned by this API is published under the',
  salvageUnionIsCreatedAnd: '. Salvage Union is created and published by',
  theLicenceCoversGameText: 'The licence covers game text and mechanics only. Entity artwork is',
  coveredThoseImagesAreUsed:
    'covered — those images are used on this site with special permission from Leyline Press and may not be redistributed. Republication of licensed text must include the legal notices required by the Salvage Union Open Game Licence 1.0b.',
  weKeepNoRecord:
    '): we keep no record; they answer in real time. A roll’s card names who rolled, and its “Roll again” button carries the roller’s Discord ID so that only they can use it. Other buttons carry the table or dice in the button itself.',
  whenYouSignInTo:
    'when you sign in to salvageunion.io with Discord, your account keeps your Discord user ID, name and avatar. The Bot uses that ID to recognise you in',
  and: 'and',
  andShowsOnlyWhatYour: ', and shows only what your account may see.',
  theChannelsIdAndName:
    '): the channel’s ID and name, the Game it posts for (or none, for solo play), who bound it and when.',
  deletesItRunByWhoever:
    'deletes it, run by the Game’s Mediator (for solo play, whoever bound it) or anyone with Manage Channels in that channel.',
  aRollMadeOnSalvageunion:
    'a roll made on salvageunion.io is posted to the bound channel as a card naming the roller. Its buttons carry the roller’s Discord ID so that only they can use them.',
  theBotDoes: 'The Bot does',
  readMessageContentExcept:
    'read message content, except the one message you choose with “Look up in Salvage Union”, which it reads to answer you and never stores. It never stores your messages.',
  yourUseOfTheBot: '— your use of the Bot is also governed by Discord’s Privacy Policy.',
  hostsTheBotAndSalvageunion:
    '— hosts the Bot and salvageunion.io, logs their errors, and stores salvageunion.io accounts, Games, sheets, bound channels and feedback (in Durable Objects and D1) and the photos you upload (in R2).',
  signedInAtSalvageunionIo: 'Signed in at salvageunion.io,',
  letsYouExportEverything:
    'lets you export everything your account holds or delete the account. Deleting it removes your Discord link, your solo channel and any feedback not yet posted. A Game’s bound channel stays with the Game until someone runs',
  forAnythingElseContact: '. For anything else, contact',
  seeAlsoThe: 'See also the',
  theBotProvidesDiceRolling:
    'The Bot provides dice-rolling and reference lookups for the Salvage Union tabletop roleplaying game via Discord slash commands (',
  withASalvageunionIoAccount:
    '). With a salvageunion.io account signed in with Discord, it also shows your account, Games and sheets, and posts Play’s rolls to a channel you bind. It is provided free of charge, “as is,” without warranty of any kind. We may change, suspend, or discontinue the Bot at any time.',
  salvageUnionIsCopyrightedBy: 'Salvage Union is copyrighted by',
  theBotIsAnUnofficial:
    '. The Bot is an unofficial, community reference tool and is not affiliated with or endorsed by Leyline Press. Game data is drawn from the community reference at',
  questionsAboutTheseTerms: 'Questions about these terms:',
  featuresFixesAndSpeedUps:
    'Features, fixes and speed-ups to the Reference and the app, newest first. For full commit history see the',
  rollsAD20OnAny: 'Rolls a d20 on any Salvage Union table. Leave',
  emptyToRollOnThe: 'empty to roll on the',
  tableTheGamesBasicD20: 'table — the game’s basic d20 resolution roll.',
  coreMechanicD20: '— Core Mechanic d20',
  whatHappensAt0Sp: '— what happens at 0 SP',
  whoActsFirst: '— who acts first',
  looksUpAnyEntityIn: 'Looks up any entity in the reference — the same search as this site’s',
  boxAutocompleteSearchesAsYou:
    'box. Autocomplete searches as you type (multi-word queries and small typos are fine); the reply shows the entity’s key stats and links to its full page here.',
  theseReadYour: 'These read your',
  accountAndItsGames: 'account and its Games.',
  withTheSameDiscordAccount:
    'with the same Discord account and the bot knows you; until then each one says how.',
  typing: 'Typing',
  filtersDiscordsCommandPicker:
    'filters Discord’s command picker to just this bot — no more fishing your roll out of a pile of identically-named commands from other bots.',
  pairTheBotWithThe: 'Pair the bot with the app: the',
  theCharacterBuilderAnd: ', the character builder, and',
  theGameTableReadThe:
    ', the Game table: read the Starter Set with no account, and sign in to build. Sheets can be shared into Discord as live public links.',
  rollsBy: 'Rolls by',
  entityMetaWithStats:
    '{itemName} — {schemaName} for the Salvage Union TTRPG. {statLine}.{traitLine}',
  entityMeta: '{itemName}: {schemaName} reference for the Salvage Union tabletop RPG.',
  techLevel: 'Tech Level',
  patternMeta: '{patternName}: a {hostName} Pattern for the Salvage Union tabletop RPG.',
  browseAll:
    'Browse all {pluralName} in the Salvage Union SRD (System Reference Document). Complete reference with stats, abilities, and details.',
  listingNeedsScripts:
    'Filtering, sorting and the other views need JavaScript, which is off: this is the whole list, in the book’s order.',
  systemReferenceDocument: 'System Reference Document',
  aboutDescription:
    'About SalvageUnion.io, an open-source System Reference Document for the Salvage Union TTRPG by Leyline Press, and its app: the {build}, where you build characters, and your {play}, where you play them.',
  mapOfTheEldridgeCoast: 'Map of The Eldridge Coast, created using Shmeppy.com',
  apiDescription:
    'The SalvageUnion.io Dataset API, version 1: every piece of Salvage Union game data as versioned, CORS-enabled JSON with a stability promise.',
  datasetApiV1: 'SalvageUnion.io Dataset API v1',
  discordBotPrivacyTitle: 'Discord Bot Privacy Policy',
  changelogDescription: 'Changes to the SalvageUnion.io reference site and its app over time.',
  discordDescription:
    'Add the SalvageUnion.io bot to your Discord server: roll on every Salvage Union table and look up any chassis, System, Module, or piece of equipment with /su.',
  salvageUnionIoDiscordBot: 'SalvageUnion.io Discord Bot',
  // /privacy/, the site's policy (the bot's own is /bot/privacy/).
  sitePrivacyDescription:
    'What SalvageUnion.io stores when you sign in: your account, sheets, Games and photos, who can see them, and how to export or delete them.',
  sitePrivacyHeading: 'SalvageUnion.io Privacy Policy',
  sitePrivacyShort:
    'Short version: reading the reference needs no account. If you sign in to SalvageUnion.io, we store your account and what you make with it: sheets, Games and photos. We store only what those features need, and you can export or delete it from Settings.',
  yourAccount: 'Your account',
  sitePrivacyAccountIs:
    'You sign in here with your Kith.town account (by email and password, Google or Discord), or with Discord inside the Discord Activity. This site’s sign-in page passes your email and password straight to Kith.town, which checks them; this site never stores a password. Your account here keeps your sheets and Games; Kith.town only tells us who you are.',
  sitePrivacyAccountKeeps:
    'Your account keeps your Discord user ID, name, avatar and the email address Discord gives us, when you have them. When you sign in with Kith, it also keeps your Kith.town account ID, so the two stay tied, and takes your name and avatar from Kith.town. The name and avatar are refreshed each time you sign in.',
  sitePrivacySession:
    'Signing in sets one session cookie, which keeps you signed in for 30 days and is renewed while you keep using the site. We store only a hash of it.',
  whatWeStore: 'What we store',
  sitePrivacySheetsLabel: 'Sheets:',
  sitePrivacySheets:
    'the Pilots, Mechs, Crawlers and NPCs you build, your patterns and your Homebrew.',
  sitePrivacyGamesLabel: 'Games:',
  sitePrivacyGames: 'the Games you run or join, their members and what is in play in them.',
  sitePrivacyPhotosLabel: 'Photos:',
  sitePrivacyPhotos: 'the pictures you upload to a sheet.',
  sitePrivacyFeedbackLabel: 'Feedback',
  sitePrivacyFeedback:
    '(“Suggest or report”): your note is posted as a public issue on our GitHub repository, without your name or ID. Until it is posted we hold the note with your account; once posted we delete the note’s text, and the rest within a day. We keep that day to limit how many notes one person sends.',
  sitePrivacyBot: 'The Discord bot stores a little more when you use it with your account. See the',
  sitePrivacyBotLink: 'bot’s privacy policy',
  whereItIsKept: 'Where it is kept',
  sitePrivacyHosting:
    'Cloudflare hosts SalvageUnion.io and stores accounts, Games, sheets and feedback (in Durable Objects and D1) and the photos you upload (in R2).',
  sitePrivacyBackups:
    'Every night a backup of the stored sheets and Games is written to a private store, kept so that a loss can be recovered.',
  whoCanSeeIt: 'Who can see it',
  sitePrivacySeeShelfLabel: 'A sheet on your own shelf:',
  sitePrivacySeeShelf: 'only you.',
  sitePrivacySeeGameLabel: 'A sheet in a Game:',
  sitePrivacySeeGame: 'the members of that Game.',
  sitePrivacySeeSharedLabel: 'A sheet you share by link:',
  sitePrivacySeeShared:
    'anyone with the link, until you unshare it. Unsharing removes the public copy at once.',
  sitePrivacySeeHomebrewLabel: 'Homebrew you share on the Reference:',
  sitePrivacySeeHomebrew: 'everyone.',
  sitePrivacySeePhotoLabel: 'A photo you upload:',
  sitePrivacySeePhoto: 'anyone who has its address. Each photo has an address of its own.',
  onYourDevice: 'On your device',
  sitePrivacyDeviceIntro: 'The site keeps some things in your browser. They stay there.',
  sitePrivacyDeviceCacheLabel: 'Saved pages:',
  sitePrivacyDeviceCache:
    'a service worker saves the site’s files and the pages you visit so that they open offline. Installed as an app, it saves every reference page.',
  sitePrivacyDeviceCopyLabel: 'Your sheets and Games:',
  sitePrivacyDeviceCopy:
    'signed in, the app keeps a copy of them on the device so that they open offline, with any edits you made offline until they are sent. Signing out removes it.',
  sitePrivacyDevicePrefsLabel: 'Preferences:',
  sitePrivacyDevicePrefs:
    'how you last set a listing’s view and columns, and similar choices. Signed in, also your name, avatar and the last Game you opened, so that every page can show them; signing out clears those.',
  sitePrivacyErrors:
    'To keep SalvageUnion.io reliable, unexpected errors are logged by our hosting provider (Cloudflare). When a page fails in your browser, it reports the error to us: its technical details, the page’s address without its query, and the site’s version. These logs are used only to diagnose and fix bugs and are retained per that provider’s standard retention.',
  analytics: 'Analytics',
  sitePrivacyAnalytics:
    'SalvageUnion.io counts page loads with Cloudflare Web Analytics. Each page loads a small script from Cloudflare that reports the page’s address, the page that linked to it and how quickly it loaded. Cloudflare states that it sets no cookies for this and does not follow you across sites. We see totals, never a person.',
  sitePrivacyDiscord:
    '— signs you in. Your use of Discord is governed by Discord’s Privacy Policy.',
  kithTown: 'Kith.town',
  sitePrivacyKith:
    '— the campaign hub this site is part of. When you make a Game, its name, its id here and your Discord user ID go to Kith.town, which keeps a table for it (seen by nobody until you sign in there) for its schedule, answers and recaps. Its Mediator can take a Game off Kith.town from the Game’s page, which stops Kith.town linking it here; what Kith.town already holds goes only with Kith.town’s own Delete my data.',
  sitePrivacyCloudflare:
    '— hosts SalvageUnion.io, stores what is listed above, logs its errors and counts its page loads.',
  koFi: 'Ko-fi',
  sitePrivacyKoFi: '— the About page loads its support button from Ko-fi.',
  exportAndDelete: 'Export and delete',
  sitePrivacyExport: 'lets you export everything your account holds or delete the account.',
  sitePrivacyDelete:
    'Deleting it removes your sign-in, your Pilots, Mechs, Crawlers and NPCs, your patterns and Homebrew, the sheets you shared and any feedback not yet posted. The Games you are in carry on without you, and one you are the Mediator of passes to its longest-standing member.',
  sitePrivacyOutlast:
    'That step does not remove the files of photos you uploaded, or the backups already taken. For those, or anything else, contact',
})
