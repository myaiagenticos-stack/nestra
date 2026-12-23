# Fork notice — NESTRA

**NESTRA — Your bots. Your machine. No cloud. No login.**

NESTRA is a fork of **Rakazo** by elie222 and contributors, used under the
Apache License 2.0. Upstream attribution is preserved here and in NOTICE,
as the license requires.

## License

Rakazo is licensed under the Apache License, Version 2.0. NESTRA is distributed under
the same license. The full license text is in [LICENSE](./LICENSE), and third-party
notices from upstream are preserved in [NOTICE](./NOTICE). Both files are kept
unmodified, as the license requires.

## Trademark / affiliation

NESTRA is an independent fork. It is **not affiliated with, endorsed by, or sponsored
by** Rakazo, elie222, or the Rakazo contributors. "Rakazo" and the Rakazo logo/mascot
are trademarks of their respective owners; NESTRA uses its own name and icon. Upstream
names that remain in the code (package scopes, environment variables, database names)
are internal identifiers kept for compatibility, not branding.

## What changed in this fork

- **Local-only**: only the "This computer" mode. Rakazo Cloud, remote/existing-server
  connection options, account sign-in (Google/social/OIDC/SCIM), and the billing
  paywall are removed or disabled; a local owner session is created automatically.
- **Build from source**: the desktop-bundled compose stack
  (`infra/compose/docker-compose.images.yml`) builds `nestra/app:local` from this
  source tree (`${NESTRA_SOURCE_DIR:-../..}`, `infra/compose/Dockerfile`) instead of
  pulling `ghcr.io/elie222/rakazo/app`. Only Postgres, busybox, and the bot-computer
  sandbox OS image are pulled. `pull_policy: build` keeps the image in sync with the
  bundled source.
- **Loopback only**: every published host port binds `127.0.0.1`; Tailscale ingress
  and the auto-updater services are removed. `SANDBOX_PROVIDER` is pinned to `docker`
  (local bot computers via the in-stack supervisor); cloud sandbox providers are gone.
- **Cloud deploy artifacts removed**: Railway, Render, cloud-init, preview (Fly), and
  the updater service, plus the server-panel standalone compose. The upstream
  production HTTPS compose is retained only as hardened, unsupported reference.
- **Rebranded**: new name, black-glass/terminal-green icon (source:
  `packages/ui-tokens/assets/nestra-icon.svg`), mobile bundle/package id
  `dev.nestra.app`, scheme `nestra`.

Everything else — the bot runtime, memory, routines, computer use, and the local
Docker sandbox — is upstream Rakazo's work, credited above.
