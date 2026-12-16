# The `SU-SRD` cloud environment

The record of the claude.ai/code environment (selector → Cloud); no CLI or API edits it, so change both together.

1. **Name `SU-SRD`; variables `OP_SERVICE_ACCOUNT_TOKEN` (item 12), `CLOUDFLARE_API_TOKEN=proxy-injected`, `CLOUDFLARE_ACCOUNT_ID`, `WRANGLER_SEND_METRICS=false`.**
   The Cloudflare token is a placeholder: the proxy injects the real one on `api.cloudflare.com`, and wrangler only needs the variable set. Metrics off because the proxy refuses `sparrow.cloudflare.com`.
2. **Network: Custom, "Also include default list of common package managers" ticked.** Keeps GitHub releases, npm and PyPI (Bun, audit, workflow lint).
3. **Extra allowed hosts.** `mcp.context7.com`, `salvageunion.io`, `www.salvageunion.io`, `assets.salvageunion.io`, `intheunionnow.com`, `www.intheunionnow.com`,
   `su-srd.alxjrvs.workers.dev`, `su-discord-bot.alxjrvs.workers.dev`, `cdn.playwright.dev`, `playwright.download.prss.microsoft.com`,
   `cache.agilebits.com`, `my.1password.com`, `discord.com`, `*.r2.cloudflarestorage.com`.
4. **No Cloudflare MCP hosts.** OAuth fails in the cloud; the connectors below stand in.
5. **Connectors (claude.ai → Customize → Connectors).** Cloudflare Developer Platform, which is deprecated: its successor is
   the Cloudflare API connector at `https://mcp.cloudflare.com/mcp` (owner OAuth). No Observability connector is installed.
6. **Signed in with no setup.** `bun run dev:backend` ([site operations](../agents/site-ops.md#local-and-agent-backends)).
7. **`bun run dev` needs no env file.** It runs the site Worker beside the dev server, with the test sign-in.
8. **Playwright.** The image's Chromium is older than `@playwright/test`'s: run e2e specs with `executablePath: '/opt/pw-browsers/chromium'`, never `playwright install`.
9. **Setup script.** Paste the script below; it runs as root, must exit 0, and is snapshotted. It warms the snapshot with the kithtown plugin's session-start hook (Bun and `op` from `.claude/pins`, dependencies), read from the attached `kith-town/kith-town`, and links `op` into `/usr/local/bin` for subagent shells.
10. **Rules text.** Attach private `kith-town/su-rules` as a second repo; `bun run rules:find` reads it.
    `bun run rules:fidelity` finds the sibling checkout itself.
11. **Multi-repo.** The project dir is `/home/user`, so the script copies `.claude/settings.json` there (permissions and the plugin). In that folder the plugin's session hooks run for each checkout.
12. **1Password.** The token reads the whole `JrvsWorks` vault (`susrd-discord-bot` included: fields `token`, `client-id`, `client-secret`); the plugin's session-start hook adds `op`.

```bash
#!/bin/bash
# SU-SRD: docs/ops/cloud-environment.md is this script's record.
# Item 9: warm the snapshot with the kithtown plugin's SessionStart hook.
HOOK=/home/user/kith-town/plugins/kithtown/hooks/session-start.sh
[ -f "$HOOK" ] || HOOK="$(ls -d "$HOME"/.claude/plugins/cache/kithtown/kithtown/*/hooks/session-start.sh 2>/dev/null | sort -V | tail -1)"
if [ -f "$HOOK" ] && grep -q kithtown_fan_out "${HOOK%/*}/lib.sh"; then
  CLAUDE_PROJECT_DIR=/home/user KITHTOWN_FAN_OUT=1 bash "$HOOK" </dev/null
  OP="$(ls -d "$HOME"/.local/share/kithtown-op/*/op 2>/dev/null | sort -V | tail -1)"
  [ -x "$OP" ] && ln -sf "$OP" /usr/local/bin/op
else
  echo "no kithtown plugin hook of 1.1.0 or later found; the session's own SessionStart will install instead."
fi
# Item 11.
[ -f /home/user/SalvageUnion-io/.claude/settings.json ] && mkdir -p /home/user/.claude &&
  cp /home/user/SalvageUnion-io/.claude/settings.json /home/user/.claude/settings.json
exit 0
```
