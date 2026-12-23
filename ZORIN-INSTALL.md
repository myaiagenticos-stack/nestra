# NESTRA — Install on Zorin OS

**Your bots. Your machine. No cloud. No login.**

NESTRA is a local-only fork of Rakazo (Apache-2.0, see `FORK-NOTICE.md`).
Everything runs on your own computer: no Rakazo Cloud, no remote server
option, no Google sign-in, no subscription/paywall.

## What you need

- Zorin OS (Ubuntu/Debian family), x86_64, 16 GB RAM recommended
- **Docker Engine + Docker Compose plugin** — the local stack (Postgres, API,
  worker, web, bot-computer supervisor) runs in Docker on your machine
- Internet for the **first run only** (pulls Postgres/busybox/computer-sandbox
  images and builds the NESTRA app image from the source bundled inside the
  AppImage). After that, NESTRA itself needs no cloud account.
- Your own model access: an API key (OpenAI / Anthropic / Google /
  OpenRouter / …) or a local OpenAI-compatible endpoint (Ollama/vLLM).
  **Billing-off ≠ model-free** — bots think with the model you connect, and
  that provider's normal usage costs are yours. There is no NESTRA fee.

## Install Docker (once)

```bash
sudo apt update
sudo apt install -y docker.io docker-compose-plugin
sudo usermod -aG docker "$USER"
# log out and back in so the docker group applies, then verify:
docker version
docker compose version
```

If `docker compose` is missing, install the Compose v2 plugin package for
your Zorin/Ubuntu release before continuing. NESTRA needs Compose v2
(`pull_policy: build` support); very old Compose may need one manual
`docker compose build` inside the stack folder (see Troubleshooting).

## Run NESTRA

1. Download `NESTRA-x86_64.AppImage`.
2. Make it executable: right-click → Properties → Permissions → Allow
   executing, or:
   ```bash
   chmod +x NESTRA-x86_64.AppImage
   ./NESTRA-x86_64.AppImage
   ```
   If it complains about FUSE: `sudo apt install -y libfuse2t64`
   (older releases: `libfuse2`).
3. First launch opens the **local setup** directly — there is no mode choice
   and no sign-in. It checks Docker, then **builds the NESTRA image on your
   computer** from the bundled source. This first build can take a while
   (image build + dependency install inside Docker); progress is shown in
   the setup window. Keep the machine plugged in.
4. When the stack is healthy, NESTRA opens straight into the app as the
   local owner. No account creation, no password, no Google.
5. Connect your model: follow onboarding / Settings → Models and paste your
   own API key (stored encrypted in your local database), or point it at a
   local endpoint. Create your first bot and give it a job.

Later launches reuse the built image and your data; startup is fast.

## Where your data lives

- App profile/settings: `~/.config/NESTRA/`
- Local stack (compose file, generated `.env`, stack token): inside the
  NESTRA user-data folder under `~/.config/NESTRA/`
- Database + bot homes/artifacts: Docker volumes (`pgdata`, `appdata`,
  `webassets`) in the `nestra-desktop` Compose project
- Everything binds to `127.0.0.1` only. Nothing is exposed to your LAN or
  the internet by NESTRA. Anyone who can use your desktop session/profile
  is the owner — lock your computer like you would for any local admin app.

## Backup

Stop NESTRA, then back up the Docker volumes and `~/.config/NESTRA`:

```bash
docker volume ls | grep nestra
docker run --rm -v nestra-desktop_pgdata:/data -v "$PWD":/backup busybox \
  tar czf /backup/nestra-pgdata.tgz -C /data .
docker run --rm -v nestra-desktop_appdata:/data -v "$PWD":/backup busybox \
  tar czf /backup/nestra-appdata.tgz -C /data .
cp -a ~/.config/NESTRA ~/nestra-config-backup
```

(Volume names may carry the Compose project prefix; check `docker volume ls`.)

## Build from source instead (optional)

```bash
unzip NESTRA-local-only-v1.0.0.zip && cd rakazo-selfhosted
# Node 24.24+ and pnpm 12.18.0 required
pnpm install --frozen-lockfile
pnpm --filter @rakazo/db generate
pnpm --filter @rakazo/web build
pnpm --filter @rakazo/desktop build
cd apps/desktop && pnpm exec electron-builder --linux AppImage --publish never
# result: apps/desktop/out/NESTRA-<version>.AppImage
```

Or run only the stack with Compose from the source tree:

```bash
docker compose -f infra/compose/docker-compose.images.yml up -d --build
```

Note: browser-only access without the desktop app cannot mint the local
owner session (the desktop shell holds the stack token). Use the AppImage.

## Troubleshooting

- **"Docker is missing / not running"** — install/start Docker, re-login for
  the `docker` group, retry from the setup window.
- **First build fails / very slow** — check disk space (allow ~10 GB for
  images/volumes), internet, and that `docker compose version` is v2.
  Retry; the build resumes from Docker layer cache.
- **Old Compose rejects `pull_policy: build`** — update Compose, or run
  `docker compose build` once in the stack folder, then relaunch NESTRA.
- **Port already in use** — another local stack/server is holding the port;
  stop it or close the other app, then retry.
- **Bot has no model** — connect your own API key/local model in Settings.
  No key = bots cannot think; this is separate from any subscription.

## Honest limits

- First-run image build on your machine is the real proof; it was not
  live-tested on a Zorin Dell by the builder (no Docker in the build VM).
- Mobile apps are renamed/re-iconed only, not local-only audited; the
  desktop AppImage is the supported path.
- Auto-update is disabled: new NESTRA builds are installed manually.
