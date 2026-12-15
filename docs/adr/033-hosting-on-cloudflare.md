# ADR-033: Hosting on Cloudflare

Current Workers, buckets and zones: [Cloudflare](../ARCHITECTURE.md#cloudflare).
The one app's single `su-srd` Worker: [ADR-050](../architecture/one-app.md).

## Decision

**1. Hosting is Cloudflare.** The app is Workers Static Assets, the Discord
bot a Worker answering HTTP interactions. Artwork is R2 `su-lp-assets` on the
custom domain `assets.salvageunion.io` (the `su-assets` Worker it replaced was
retired in 4.5). Zone rules on that host, descriptions starting "artwork":
URL rewrites of `*-{440,880,1760}[q80].webp` to `/cdn-cgi/image/width=W,quality=80,format=webp/…`;
response headers (CORS `*`, CSP `default-src 'none'; sandbox`, the site's
security headers, `cache-control` immutable on 200 and `no-store` otherwise);
a cache rule; and a WAF block on `raw.http.request.uri.path` starting
`/cdn-cgi/`, so only the two widths ever bill.

**4. GitHub Actions deploys both Workers, after green CI** (amended
2026-12-11; from 2026-12-05 it was Cloudflare Workers Builds, before that
GitHub Actions with `wrangler`). Jrvs chose one deploy path for every JRVS.works
site, and nothing shipping before CI passes: `.github/workflows/deploy.yml`
calls the shared Deploy from jrvs-works/ci once the `CI` workflow is green on
`main`'s head. Its jobs still call `tools/workers-builds.ts`, so what a deploy
does is reviewed in git: `build`, then `deploy` on `main` (D1 migrations,
`wrangler deploy`, the smoke list); the bot's `deploy-bot`; and, only for a PR
labelled `preview`, `preview`. Credentials come from the kith-town-ci
1Password Environment; GitHub holds only the 1Password service account token.
Both Workers' Workers Builds connections are disconnected, or a push would
deploy twice, once ahead of CI. Only `CI` gates a deploy: the shared Review
and Audit checks on `main` do not, because a merge already needed both green
on its PR.

**5. Convex stays, and nothing here may foreclose moving it.** The
Worker↔Convex boundary stays plain HTTP with a bearer token.
Superseded by [ADR-064](064-cloudflare-rooms.md): Durable Object rooms
replace Convex in 4.5.0.

**6. Everything runs on the existing `alxjrvs@gmail.com` account**, shared with
RANDSUM's Workers (`randsum-rdn`, `randsum-site`) on one Workers Paid plan and
the `alxjrvs.workers.dev` subdomain (renaming it moves RANDSUM's Workers).
Preview URLs are `<alias>-<worker>.alxjrvs.workers.dev`.

**7. A failed gate halts the deploy.** No gate is worked around, relaxed, or
retried with different parameters to obtain a pass.

## Consequences

- **The bot shows as permanently offline** (presence needs a gateway); its
  liveness is `/health`, checked by `tools/smoke-production.sh` after every
  deploy and nightly. Its endpoint is application-wide: no canary, so the
  signed replay harness is the pre-deploy gate.
- **Workers module scope forbids timers, async I/O and randomness** (`new
  REST()` throws there; so would module-scope observability).
- **Zod's `jitless` is load-bearing for the runtime** (workerd bans `new
  Function`): never revert `packages/salvageunion-reference/lib/zod.ts`.

## Credentials

- Builds use a Cloudflare build token, `workers-builds-su`: the user token
  the dashboard creates when a Worker is connected (27 permissions, *D1: Edit*
  among them). Workers cannot be scoped per script, so it can edit any Worker on the account: do not describe it as
  contained. It lives in Cloudflare's build settings, never in GitHub, a
  `wrangler.jsonc` or a tracked `.env`.
- The bot's build holds `DISCORD_TOKEN` as a build secret, to register its
  slash commands after each deploy; `deploy-bot` refuses to ship without it.
- GitHub holds no deploy credential: `RETIRED_SECRETS` in
  `tools/environments.ts` keeps a copy red in the gate and nightly.
- Every production deploy follows a merge to `main` of an up-to-date branch
  that passed `CI Success`.

## Accepted risks

- **No automatic rollback:** recovery is a rollback to an earlier deployment
  in the Cloudflare dashboard, or a revert merged to `main`.
- **The build token reaches the whole account**, RANDSUM's Workers included;
  with an agent PAT and no required human review, merging reaches production.
- **Every branch pushed to this repository builds a Preview** with that token;
  only collaborators can push, and forks never build.
- **The site and the bot deploy independently:** the site binds the bot's
  `Relay` entrypoint, so a change across both is live once both builds finish.

## Configuration outside the repo

Invisible to `grep`, set in the Cloudflare dashboard: Images Transformations,
**Always Use HTTPS** (both zones; HSTS alone protects only returning
browsers), **Minimum TLS 1.2**, **Tiered Cache** (Smart), **Block AI bots**,
and **Web Analytics** (the edge injects its beacon into every HTML page; each
`_headers` CSP allows its two origins; never add the beacon by hand). A missing
chunk's 404 is the Worker's `no-store`, not a dashboard rule.
`tools/smoke-production.sh` asserts the https 301s and the 404.

| Zone                | When host equals        | Then                                          |
| ------------------- | ----------------------- | --------------------------------------------- |
| `salvageunion.io`   | `www.salvageunion.io`   | 301 → `https://salvageunion.io` + path, query |
| `intheunionnow.com` | `www.intheunionnow.com` | 301 → `https://intheunionnow.com` + path, query |
| `intheunionnow.com` | `intheunionnow.com`     | 301 → `https://salvageunion.io/build` + path, query |

`_redirects` cannot do this (domain-level redirects are ignored silently).
Building one from the "Redirect from WWW to root" template: tick **Preserve
query string**, and **decline** its proxied `www` record (wrangler's
custom-domain attach creates it and 409s on a duplicate). `www` stays a Worker
custom domain, so a missing rule serves the site rather than an error.
