# Task & Bug Tracker

A personal, mobile-friendly web app for tracking tasks, bugs, and feature
ideas. Built to run on your own Docker host behind a Cloudflare tunnel.

## Stack

- **Next.js 15** (App Router) + **TypeScript** + **React 19**
- **PostgreSQL** via **Prisma**
- **Auth.js (NextAuth v5)** with **Google** sign-in, locked to an email allowlist
- **Tailwind CSS** for a bright, mobile-first UI
- Installable as a PWA

## Status

All four planned steps are done. In place now:

- **Foundation:** scaffold, security headers, full database schema, Google
  sign-in gated by a UI-managed email allowlist, Docker Compose with startup
  migrations, and a first-run setup wizard for configuration.
- **Core app:** quick capture; task/bug/feature boards and lists; per-project
  custom statuses and labels; inline editing, comments, and change history;
  photo/file/link attachments. Mobile-first.
- **API & MCP:** a token-authenticated REST API (`/api/v1`), a remote MCP
  endpoint (`/api/mcp`) that Claude, Gemini, and other agents connect to with
  OAuth sign-in or an API token, and a local stdio MCP server (see below).
- **Dashboard & Calendar:** an analytics dashboard (open/overdue/due-this-week
  stats, breakdowns by type, priority, and project, plus recent activity) and
  opt-in Google Calendar sync for due dates (see below).

## REST API

Create a token in the app under **Settings → API tokens** (shown once). Pass
it as a bearer token:

```bash
BASE=https://your-host
TOKEN=ptb_xxx

# list open items
curl -H "Authorization: Bearer $TOKEN" "$BASE/api/v1/items?open=true"

# create a bug
curl -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"project":"APP","title":"Login button broken","type":"BUG","priority":"HIGH"}' \
  "$BASE/api/v1/items"
```

Endpoints:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/v1/projects` | List projects + statuses |
| POST | `/api/v1/projects` | Create a project |
| GET | `/api/v1/items` | List items (`?project=&type=&open=&q=&limit=`) |
| POST | `/api/v1/items` | Create an item (by project `key`) |
| GET | `/api/v1/items/:id` | Get one item |
| PATCH | `/api/v1/items/:id` | Update (status by name) |
| DELETE | `/api/v1/items/:id` | Delete an item |
| POST | `/api/v1/items/:id/comments` | Add a comment |

Tokens are stored only as SHA-256 hashes, are read-only unless you choose
read & write, can be given an expiry, and can be revoked at any time. Every
call is scoped to the token owner's data and rate limited.

## MCP (AI agents)

**Remote endpoint:** `https://your-host/api/mcp` (Streamable HTTP). This is what
Claude (web, desktop, phone, Claude Code), Gemini CLI, Cursor, and other agents
connect to. The Claude app signs in with OAuth (you approve it with your Google
login); other clients send an API token as a bearer header. Tools:
`list_projects`, `list_items`, `get_item`, `create_item`, `update_item`,
`add_comment`, `create_project`.

**See [docs/AI-AGENTS.md](docs/AI-AGENTS.md) for copy-paste setup for each
agent and the security model.**

**Local stdio server:** `src/mcp/server.ts` exposes the same tools over stdio by
calling the REST API, for clients that can only launch local servers:

```bash
TRACKER_URL=https://your-host TRACKER_TOKEN=ptb_xxx npm run mcp
```

Example `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "tracker": {
      "command": "npx",
      "args": ["tsx", "/path/to/PersonalTaskBug/src/mcp/server.ts"],
      "env": {
        "TRACKER_URL": "https://your-host",
        "TRACKER_TOKEN": "ptb_xxx"
      }
    }
  }
}
```

Tool definitions live in `src/mcp/tools.ts` and are shared by both servers.

## Local development

```bash
cp .env.example .env     # set DATABASE_URL and AUTH_SECRET
npm install
npx prisma migrate dev   # create the schema in your local Postgres
npm run dev              # http://localhost:3000
```

Only `DATABASE_URL` and `AUTH_SECRET` go in `.env` — they are needed to boot
the app and the database. Everything else is configured in the UI (see below)
and stored in the database.

### Configuration

The app is configured through its own UI, not environment variables:

- **First run:** opening the app redirects you to a **setup wizard** at
  `/setup`. Enter your Google OAuth Client ID and Secret, the email
  address(es) allowed to sign in, and the max upload size. The wizard shows the
  exact redirect URI to register with Google. Once saved, the wizard closes.
- **Later:** change any of it under **Settings → Sign-in & access** while
  signed in.

The Google Client Secret is encrypted at rest (AES-256-GCM, with a key derived
from `AUTH_SECRET`) before being stored.

#### Google OAuth

1. In the [Google Cloud Console](https://console.cloud.google.com/) create an
   OAuth 2.0 Client ID (type: Web application).
2. Add the authorized redirect URI the setup wizard shows you — it is
   `<your app URL>/api/auth/callback/google` (e.g.
   `https://tracker.example.com/api/auth/callback/google`, plus
   `http://localhost:3000/api/auth/callback/google` for local dev).
3. Paste the client ID and secret into the setup wizard, and add your Google
   address to the allowed emails. Only listed accounts can sign in.
4. Sign-in requests the `calendar.events` scope so due-date sync can work.
   Enable the Google Calendar API in your Cloud project. Calendar access is
   only *used* when you turn sync on in Settings.

## Deploy with Docker

```bash
cp .env.example .env     # set a strong AUTH_SECRET and the POSTGRES_* values
docker compose up -d --build
```

The `app` service publishes a host port (`APP_PORT`, default 3000), bound to
localhost by default (`APP_BIND=127.0.0.1`) so it isn't exposed on your LAN —
point your Cloudflare tunnel or reverse proxy at `http://localhost:${APP_PORT}`.
Set `APP_BIND=0.0.0.0` to reach it from other machines on the LAN. If
`cloudflared` runs as a container on the same Compose network, it can reach the
app directly at `http://app:3000`. Migrations run automatically on startup.

After the containers are up, open the app and complete the one-time setup
wizard to configure Google sign-in.

To seed a starter project after your first sign-in:

```bash
docker compose exec app node_modules/.bin/tsx prisma/seed.ts
```

## Dashboard

`/dashboard` gives an at-a-glance view: counts of open, overdue, and
due-this-week items plus completed totals, horizontal-bar breakdowns of open
items by type, priority, and project, and a recent-activity feed. Everything
is scoped to your data and links through to the items.

## Google Calendar sync

Opt-in, under **Settings → Google Calendar sync**. When enabled, any item with
a due date is mirrored to your Google Calendar as an all-day event and kept in
sync when the date changes or the item is deleted. It uses the OAuth tokens
from sign-in (refreshing as needed) and targets the calendar ID you choose
(`primary` by default). Sync is best-effort: a calendar hiccup never blocks
saving an item. If you enabled it before granting calendar access, sign out
and back in to approve the scope.

## Security notes

- The two bootstrap environment variables (`DATABASE_URL`, `AUTH_SECRET`) are
  validated at startup (`src/env.ts`) — the app refuses to boot if misconfigured.
- UI-configured secrets (the Google Client Secret) are encrypted at rest with
  AES-256-GCM, keyed from `AUTH_SECRET`, so a database dump alone can't reveal
  them.
- Until setup is complete, no auth provider is registered and every route
  redirects to the setup wizard; the setup action refuses to run once setup is
  done.
- Sign-in is restricted to an explicit email allowlist, not just "any Google
  account".
- Security headers (`X-Frame-Options`, `nosniff`, referrer and permissions
  policy) are set on every response.
- API tokens, OAuth refresh tokens, and authorization codes are stored only
  as hashes. Tokens default to read-only, are rate limited, and are
  revocable; OAuth connections require PKCE and your approval. See
  [docs/AI-AGENTS.md](docs/AI-AGENTS.md#security).
