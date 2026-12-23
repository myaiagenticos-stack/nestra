<p align="center">
  <img src="./docs/nestra-icon.png" alt="NESTRA icon" width="128" />
</p>

<h1 align="center">NESTRA</h1>

<p align="center"><strong>Your bots. Your machine. No cloud. No login.</strong></p>

NESTRA is a local-only desktop app for running a team of persistent AI bots on
your own computer. Each bot has a job, its own memory, routines, a model you
choose, and a real computer (browser + terminal) in a local Docker sandbox.
Bots work in the background, delegate to each other, and collaborate in group
chats.

NESTRA is a fork of the open-source Rakazo project (Apache-2.0), reworked to be
**local-only**:

- **No cloud mode** — only the "This computer" setup. There is no hosted
  service, no remote/existing-server connection option, and no phone-home.
- **No login** — no Google/social sign-in, no account, no password. A local
  owner session is created automatically on your machine.
- **No paywall** — billing is removed. You bring your own model API key (or a
  local model); that is the only external service a bot talks to.
- **Loopback only** — every published port binds `127.0.0.1`. The stack runs
  via Docker Compose on your machine and builds its app image from this
  source tree instead of pulling a prebuilt app image.

## Install (Linux / Zorin OS)

Download `NESTRA-x86_64.AppImage` from the
[latest release](https://github.com/myaiagenticos-stack/nestra/releases), then:

```bash
chmod +x NESTRA-x86_64.AppImage
./NESTRA-x86_64.AppImage
```

Requirements:

- **Docker Engine + Compose plugin**, running, with your user able to use it.
  NESTRA uses Docker for its database/API/worker stack and for each bot's
  sandbox computer.
- Internet on first launch (the local stack image is built on your machine and
  the bot-computer sandbox image is pulled once).
- If the AppImage will not start on Zorin/Ubuntu: `sudo apt install -y libfuse2t64`

First launch goes straight to the local setup — no mode choice, no sign-in,
no payment. Connect your model API key inside the app, create your first bot,
and go. See [ZORIN-INSTALL.md](./ZORIN-INSTALL.md) for details.

## Status

v1.0.1. Live-tested on Zorin OS 18.2 (X11): local stack boots, bots import,
group chat works. This is a personal fork published as-is; expect rough edges
outside the Linux AppImage path. Some internal identifiers (package scopes,
environment variable names) still carry upstream naming for compatibility —
they are not branding. See [FORK-NOTICE.md](./FORK-NOTICE.md) and
[FORK-CHANGES.md](./FORK-CHANGES.md).

## License

Apache License 2.0 — see [LICENSE](./LICENSE) and [NOTICE](./NOTICE).
NESTRA is an independent fork and is not affiliated with or endorsed by the
upstream project or its contributors. Upstream credit is preserved in
[FORK-NOTICE.md](./FORK-NOTICE.md), as the license requires.
