<p align="center">
  <img src="apps/web/public/icons/kzzt-192.png" alt="KZZT" width="96" height="96" />
</p>

<h1 align="center">KZZT</h1>

<p align="center">
  Self-hosted realtime chat: servers and channels, private messages, voice, video and screen sharing.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-00f59b" alt="License: AGPL-3.0" /></a>
  <a href="https://github.com/thedoctorsmith/KZZT/actions/workflows/typecheck.yml"><img src="https://github.com/thedoctorsmith/KZZT/actions/workflows/typecheck.yml/badge.svg" alt="CI" /></a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#self-hosting">Self-hosting</a> ·
  <a href="#desktop-app-optional">Desktop app</a> ·
  <a href="#development">Development</a>
</p>

<p align="center">
  <img src=".github/assets/overview.webp" alt="A KZZT server: channel list, conversation with a poll and reactions, member list" width="100%" />
</p>

<table>
  <tr>
    <td width="50%"><img src=".github/assets/voice.webp" alt="A voice channel with a member sharing their screen" /></td>
    <td width="50%"><img src=".github/assets/arena.webp" alt="An arena fight between three bots in a channel" /></td>
  </tr>
</table>

## What is KZZT?

KZZT is a chat platform for a community, a group of friends or a team, in the style of Discord,
that you run on your own server. Messages, files and accounts stay on that server.

- **One command to install.** `docker compose` starts the web app, the API, PostgreSQL, Redis and
  an HTTPS proxy that gets its certificate on its own.
- **Nothing else required.** An SMTP account for e-mails is the only outside service needed.
  CAPTCHA, a TURN relay, GIF search, Steam and Telegram alerts are optional.
- **English and French.** Each member picks their language; server messages and e-mails follow it.
- **Voice and video between members.** WebRTC calls connect people directly, with an optional relay
  for strict networks.
- **Account security.** Argon2id passwords, two-factor authentication, an e-mailed code to sign in
  from a new device, session management, data export and account deletion.
- **Desktop app.** An optional Tauri app for macOS, Windows and Linux, built for your domain.

## Features

### Servers, channels and messages

Text and voice channels, roles, invitation links, moderation (kick, ban, slow mode) and pinned
messages. Messages support replies, reactions, mentions, edits, file uploads, polls, GIFs, link
previews and code blocks. Search filters by author, channel, links, files or images. A summary shows
what happened while you were away, and self-destructing messages disappear after being read.

<img src=".github/assets/messages.webp" alt="A channel with a code block and reactions" width="100%" />

### Voice, video and screen sharing

Join a voice channel in one click, turn on your camera, or share a screen, a window or a tab with
its sound. Noise reduction, push-to-talk and per-device settings are included.

### Private messages and calls

Friends added by request or with a personal invitation link, one-to-one conversations, voice and
video calls, blocking, and a setting for who may write to you.

<img src=".github/assets/direct-messages.webp" alt="A private conversation with a call in its history" width="100%" />

### Shared music and the bot arena

Paste YouTube links in a channel's queue and listen together, in sync. In the arena, each member
builds a robot (stats, an attack, a look) and challenges others in a channel: duels, free-for-all and
tournaments, replayed as an animation for everyone.

<img src=".github/assets/music.webp" alt="A channel's shared music queue" width="100%" />

### Customization and shortcuts

Color themes, animated avatar frames and profile scenes, typing sounds, ringtones, keyboard
shortcuts and a command palette to jump anywhere. Stealth mode scrambles the conversation on screen
with one shortcut.

<table>
  <tr>
    <td width="50%"><img src=".github/assets/customization.webp" alt="Profile appearance settings with avatar frames" /></td>
    <td width="50%"><img src=".github/assets/command-palette.webp" alt="The command palette" /></td>
  </tr>
</table>

### Accounts, security and administration

E-mail verification, two-factor authentication (authenticator app and backup codes), QR code sign-in
from a phone, a list of signed-in devices, data export and account deletion. Administrators get a
console with live statistics, reports, members, servers, files, an audit log and registration
settings (open, invitation only or closed). Opening it requires two-factor authentication.

<table>
  <tr>
    <td width="50%"><img src=".github/assets/security.webp" alt="Turning on two-factor authentication" /></td>
    <td width="50%"><img src=".github/assets/admin.webp" alt="The admin console overview" /></td>
  </tr>
</table>

## Self-hosting

### Requirements

- A Linux server with [Docker](https://docs.docker.com/engine/install/) and the Compose plugin (2 GB of RAM is enough for a small community).
- A domain name whose DNS record points to the server, with ports **80** and **443** open.
- An SMTP account to send e-mails (address verification, password reset). Any provider works.

### Install

```bash
git clone https://github.com/thedoctorsmith/KZZT.git kzzt && cd kzzt
cp .env.example .env
```

Edit `.env`. The required values are at the top of the file:

| Variable | Value |
|---|---|
| `PUBLIC_DOMAIN` | your domain, e.g. `chat.example.org` |
| `ACME_EMAIL` | your e-mail, for the HTTPS certificate |
| `POSTGRES_PASSWORD`, `REDIS_PASSWORD` | random passwords |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `TWO_FACTOR_ENCRYPTION_KEY` | each one generated with `openssl rand -hex 32` |
| `INVITE_MASTER_CODE` | a code of 16+ characters, to create the first accounts |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | your SMTP provider |
| `DEFAULT_LOCALE` | `en` or `fr`: language used when a visitor's browser asks for another one |

Then start KZZT:

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

The first start builds the images (a few minutes) and creates the database. KZZT is then
available at `https://<PUBLIC_DOMAIN>`.

### First administrator

1. Sign up on your instance with the `INVITE_MASTER_CODE` as invitation code.
2. Make that account an administrator:

   ```bash
   docker compose -f docker-compose.prod.yml exec postgres \
     psql -U kzzt -d kzzt -c "UPDATE users SET is_admin = true WHERE email = 'you@example.org';"
   ```

3. Sign in again and turn on two-factor authentication in Settings › Account & Security. The admin
   console (shield icon) then lets you choose who can register: closed, invitation only or open.

### Legal pages

The terms of service, privacy policy and legal notice are templates based on EU law (GDPR, DSA), in
English (`apps/web/src/data/legal.en.ts`) and French (`legal.fr.ts`). Fill in your details once in
`apps/web/src/data/legalPublisher.ts` (publisher, contact, host, e-mail provider, data protection
authority, minimum age, governing law), then the backup policy in each language. Values still to
fill in show in amber. Have the texts checked for your country, adapt them to your situation, then
rebuild (`up -d --build`). As the operator of your instance, you are responsible for the data it holds.

### Optional services

Each one is enabled by filling in its keys in `.env` (see the comments there). Without it, the
feature is simply unavailable.

| Service | Feature |
|---|---|
| Cloudflare Turnstile | CAPTCHA on sign-up and password reset |
| Cloudflare Realtime TURN | relay for voice and video when a direct connection fails (strict NATs) |
| Giphy | GIF search |
| Steam | account linking and "currently playing" |
| Telegram | security alerts for administrators |

### Updating

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build
```

Database migrations run automatically when the API starts.

### Backups

Everything lives in Docker volumes. At minimum, back up the database and the uploaded files regularly:

```bash
docker compose -f docker-compose.prod.yml exec postgres pg_dump -U kzzt kzzt | gzip > kzzt-$(date +%F).sql.gz
docker run --rm -v kzzt_uploads:/data -v "$PWD":/backup alpine tar czf /backup/uploads-$(date +%F).tar.gz -C /data .
```

The volume name depends on the folder name (`<folder>_uploads`): check it with `docker volume ls`.

## Desktop app (optional)

The desktop app is a window on your instance. It must be built for your domain, on the target
operating system, with [Rust](https://www.rust-lang.org/tools/install) and the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) installed:

```bash
pnpm install
node scripts/set-domain.js chat.example.org
pnpm desktop:build
```

The installers are written to `apps/web/src-tauri/target/release/bundle/`. Unsigned builds show a
warning on first launch (macOS Gatekeeper, Windows SmartScreen).

Automatic updates are off. To turn them on, generate a key pair with `pnpm --filter @kzzt/web tauri signer generate`,
put the public key in `apps/web/src-tauri/tauri.conf.json` (`plugins.updater.pubkey`), set
`bundle.createUpdaterArtifacts` to `true`, build with the private key in `TAURI_SIGNING_PRIVATE_KEY`,
and serve the files and a `latest.json` manifest from a `desktop-releases/` folder mounted in the API
container (see `apps/api/src/routes/updates.ts`).

## Tech stack

| Part | Technologies |
|---|---|
| Web app | React 19, Vite 6, Tailwind CSS 4, i18next, Socket.IO client |
| Desktop app | Tauri 2 |
| API | Node.js 22, Fastify 5, Socket.IO 4, Zod |
| Data | PostgreSQL 16 with Drizzle ORM, Redis 7 |
| Realtime media | WebRTC, optional Cloudflare TURN relay |
| Deployment | Docker Compose, Caddy (HTTPS), nginx (web app) |

KZZT was written with a lot of help from Claude Opus 5.5, Anthropic's AI model.

## Development

Requirements: Node.js 22, pnpm (`corepack enable`), Docker.

```bash
pnpm install
docker compose up -d                     # PostgreSQL (port 5433) and Redis
pnpm --filter @kzzt/api db:migrate       # create the database schema
pnpm dev:seed                            # optional: test accounts ALICE, BOB, CHARLIE (@dev.test)
pnpm dev                                 # web on http://localhost:1420, API on http://localhost:4000
```

No `.env` is needed for development. Without SMTP, e-mails are printed in the API logs.

| Command | |
|---|---|
| `pnpm typecheck` | TypeScript |
| `pnpm lint` | ESLint |
| `pnpm format:check` | Prettier |
| `pnpm test` | unit tests (Vitest) |
| `pnpm build` | build shared, API and web |
| `pnpm --filter @kzzt/api db:generate` | new migration after a change in `apps/api/src/db/schema.ts` |

Interface texts live in `apps/web/src/locales/en.json` and `fr.json`. Server messages and e-mails
are translated in `apps/api/src/i18n/`.

### Project structure

```
apps/
  web/          React + Vite web app
    src-tauri/  Tauri desktop app
  api/          Fastify + Socket.IO API, PostgreSQL through Drizzle, Redis
packages/
  shared/       types and logic shared by both (including the arena)
scripts/        desktop app domain setup, version bump, load test
```

## Security

See [SECURITY.md](SECURITY.md) to report a vulnerability.

## License

[GNU AGPL-3.0](LICENSE). You can use, modify and host KZZT, including for a paid service, as long
as you publish the source code of your version, modifications included, under the same license.

## Support

KZZT is free. If it is useful to you, you can support its author on [Ko-fi](https://ko-fi.com/kzzt).
