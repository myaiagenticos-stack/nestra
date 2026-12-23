# NESTRA — Fork Changes vs Rakazo upstream

Upstream: github.com/myaiagenticos-stack/nestra @ bbb3f8c (2026-12-23), Apache-2.0.
Fork: **NESTRA** — "Your bots. Your machine. No cloud. No login."
License/attribution: `LICENSE` + `NOTICE` kept, see `FORK-NOTICE.md`.
Internal `@rakazo/*` package names and `RAKAZO_*` env var names are kept
deliberately: renaming them would break workspace imports, compose
interpolation and stored config for zero user benefit. User-visible brand,
app identity, protocol, icons and strings are NESTRA.

## Desktop (`apps/desktop`)
- Cloud + Existing-instance setup modes deleted; setup is a single locked
  This-computer flow that auto-starts the local Docker stack.
- First launch (no saved setup) goes to local setup, never a remote URL
  (upstream silently opened Rakazo Cloud — the root cause of the Google
  login + paywall experience).
- Old saved cloud/existing configs are rejected and migrated to local;
  non-loopback env URL overrides are ignored.
- Server-switching UI/IPC/preload bridges removed; phone/LAN/Tailscale
  access disabled, web bind forced to 127.0.0.1.
- Upstream auto-update disabled (publish feed removed + code guard), so the
  fork cannot update back into the Rakazo cloud build.
- Stack builds the app image locally: `compose up -d --build` with
  `NESTRA_SOURCE_DIR` pointing at source bundled in the AppImage
  (`resources/source`), image `nestra/app:local`. No `compose pull` of the
  upstream app image. Computer sandbox image still pulls upstream
  (sandbox OS only, no fork code).
- Auto-session: desktop injects `x-nestra-stack-token` only into
  `POST /api/auth/local-owner/session` on the managed loopback origin;
  forged/redirect-carried headers are stripped elsewhere.
- Rename: productName NESTRA, appId `dev.nestra.desktop`, protocol
  `nestra://` (old `rakazo://` rejected), executable `nestra`.

## API / auth / billing (`apps/api`, `packages/auth`, adapter env selection)
- Hard-disabled at the composition root even if env vars are set: Google/
  Apple social, OIDC, SCIM, Stripe/store billing, credit codes, demo
  account, payment wallet, cloud agents, phone-home (release check, plugin
  registries, experiments, analytics/Sentry/Axiom scrubbed).
- Capabilities endpoint always reports `providers: []`, `billing: false`.
- Public signups closed; billing routes unmounted; run gating inert.
  Billing DB tables/migrations kept (dropping breaks RLS/triggers).
- `POST /api/auth/local-owner/session`: mounted only when the desktop stack
  token is configured (else 404); constant-time token check (401 on
  mismatch); idempotently ensures one local owner `owner@nestra.local`
  (org+Space+membership, serverAdmin, random unusable password, hash only)
  and mints a normal Better Auth session cookie. No login screen, no
  generated credential ever shown/logged/committed.
- Remote sandbox providers unselectable (degrade to docker/none with a
  warning); only docker/desktop/local-vm/incus/none/fake. Cloud agents
  forced to none/emulator. Computer-provider Settings disabled.

## Web (`apps/web`)
- SubscriptionGate, paywall, billing settings/UI, auth pages (sign-in/up,
  Google, passkey, OTP), sign-out and account-switching deleted.
- `/` → `/app`; legacy auth/redeem routes redirect into the app.
- Session bootstrap: no session → one bounded
  `POST /api/auth/local-owner/session` attempt → refetch; loading screen,
  then honest "local stack not ready" + Retry on failure. Never a login form.
- Title/meta/manifest renamed to NESTRA + tagline.

## Infra (`infra/`, root)
- Bundled compose (`docker-compose.images.yml`) transformed: app services
  build `nestra/app:local` from `${NESTRA_SOURCE_DIR}` (`pull_policy:
  build`); postgres/busybox/computer-sandbox still pull; tailscale/updater
  services removed; billing/social/OIDC/SCIM/cloud-sandbox env passthrough
  stripped; `SANDBOX_PROVIDER=docker` pinned; all host ports 127.0.0.1.
- Deleted: `railway.json`, `render.yaml`, `infra/railway`, `infra/render`,
  `infra/cloud-init`, `infra/preview`, `infra/updater`, standalone compose
  trio. Dockerfile updated for deleted updater manifest. Lockfile
  regenerated (updater importer removed).
- Prod compose retained but banner-marked NOT SUPPORTED and hardened.

## Branding
- New icon everywhere feasible: black-glass charcoal blob, terminal-green
  oval eyes, nest arc, status dot, near-black rounded square (SVG source
  `packages/ui-tokens/assets/nestra-icon.svg`; desktop/web/mobile/chrome/
  ui-tokens assets regenerated; `Rakazo.icon` → `Nestra.icon`).
- Mobile renamed (name/slug/scheme/bundleId `dev.nestra.app`), upstream
  EAS project/OTA/owner removed. Mobile is not otherwise local-only audited.
- README fork banner, `FORK-NOTICE.md`, `ZORIN-INSTALL.md`, this file.

## Known remaining upstream surfaces (honest)
- In-app strings/locales still contain some Rakazo mentions outside touched
  areas; new strings fall back to English until a translation pass.
- `apps/www` marketing site and `apps/exact` remain in source (not shipped
  in the AppImage flow); exact icons replaced, www art not.
- Password sign-in route still exists for pre-existing accounts (owner
  password is unusable by design); email-OTP remains if email configured.
- Stored DB computer-provider selection from a pre-existing install could
  still name a remote provider; Settings UI for changing it is disabled.
- Desktop e2e setup spec and some scripts/checks baselines may still
  reference deleted flows (see build report for test status).
