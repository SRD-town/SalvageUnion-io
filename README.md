# SUSRD

[![CI](https://github.com/kith-town/SalvageUnion-io/actions/workflows/ci.yml/badge.svg)](https://github.com/kith-town/SalvageUnion-io/actions/workflows/ci.yml)
[![E2E (nightly)](https://github.com/kith-town/SalvageUnion-io/actions/workflows/e2e-nightly.yml/badge.svg?branch=main)](https://github.com/kith-town/SalvageUnion-io/actions/workflows/e2e-nightly.yml)
[![CodeQL](https://github.com/kith-town/SalvageUnion-io/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/kith-town/SalvageUnion-io/actions/workflows/codeql.yml)

[![Bun](https://img.shields.io/badge/Bun-runtime-f9f1e1?logo=bun&logoColor=000)](https://bun.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=fff)](https://www.typescriptlang.org)
[![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=fff)](https://react.dev)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-f38020?logo=cloudflare&logoColor=fff)](https://workers.cloudflare.com)
[![Biome](https://img.shields.io/badge/lint%20%26%20format-Biome-60a5fa?logo=biome&logoColor=fff)](https://biomejs.dev)

[![SRD](https://img.shields.io/badge/SRD-salvageunion.io-1f2a44)](https://salvageunion.io)
[![Build and Play](https://img.shields.io/badge/Build%20%26%20Play-salvageunion.io%2Fbuild-1f2a44)](https://salvageunion.io/build)
[![JSON API](https://img.shields.io/badge/API-salvageunion.io%2Fapi-1f2a44)](https://salvageunion.io/api/)
[![Discord](https://img.shields.io/badge/Discord-join-5865f2?logo=discord&logoColor=fff)](https://discord.gg/kMwD2bWgtC)
[![Licence: Salvage Union OGL 1.0b](https://img.shields.io/badge/licence-Salvage%20Union%20OGL%201.0b-8a8a8a)](https://leyline.press/pages/salvage-union-open-game-licence-1-0b)

A Bun monorepo of tools for **Salvage Union**, the tabletop RPG by
[Leyline Press](https://leyline.press/).

| Workspace | What it is |
| --- | --- |
| [`apps/web`](apps/web) | The app at [salvageunion.io](https://salvageunion.io): the SRD's pre-rendered reference pages (built by Astro with React islands, and a public [JSON API](https://salvageunion.io/api/)), and the app, the character builder and game manager at [salvageunion.io/build](https://salvageunion.io/build) (React, TanStack Router; Durable Object rooms and D1 on the Worker). One source tree, one component library (`src/components/`), one build. |
| [`apps/discord-bot`](apps/discord-bot) | The Discord bot: roll on tables, look up entities, play in an app Game. |
| [`packages/salvageunion-reference`](packages/salvageunion-reference) | The schema-validated game dataset and its TypeScript ORM. |
| [`packages/game-domain`](packages/game-domain) | The schemas and rules the app, its rooms and the bot share. |
| [`packages/gates`](packages/gates) | The library behind the repo's gates, run from [`tools/`](tools). |

## Getting started

```bash
bun install        # Bun at the version package.json pins; also installs the git hooks
bun run dev        # the SRD, and the app at /build on a local Worker
bun run check      # every gate, ending in a pass/fail table
```

[AGENTS.md](AGENTS.md) is the command reference; each workspace's `CLAUDE.md`
adds what is particular to it. [docs/README.md](docs/README.md) maps a task to
its doc, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) records what is true
and why.

Commits are conventional, with a scope (`feat(web):`, `fix(bot):`, `ci:`):
the squash title becomes the changelog. Report security issues through
[SECURITY.md](SECURITY.md).

## Licence and credits

The game data is published under the Salvage Union Open Game Licence 1.0b. It
was first copied from
[wfreinhart/salvage-union-tracker](https://github.com/wfreinhart/salvage-union-tracker)
and later forked from
[sbergot/salvageunion-data](https://github.com/sbergot/salvageunion-data).

Salvage Union is copyrighted by Leyline Press. Salvage Union and the "Powered
by Salvage" logo are used with permission of Leyline Press, under the Salvage
Union Open Game Licence 1.0b.
