# Connecting AI agents (Claude, Gemini, and others)

The tracker exposes a **remote MCP endpoint** that any MCP-capable agent can
use to list, create, and update your items over the internet, plus the
**REST API** for anything without MCP support.

| What | URL |
| --- | --- |
| MCP endpoint (Streamable HTTP) | `https://tracker.example.com/api/mcp` |
| REST API | `https://tracker.example.com/api/v1` |

Replace `tracker.example.com` with your host. **Settings → Connect an AI agent**
in the app shows your exact URLs.

There are two ways an agent can authenticate:

1. **Sign in (OAuth).** The agent opens your tracker's sign-in page, you sign in
   with Google and approve it, and the agent gets a short-lived token that it
   refreshes on its own. This is what the Claude app uses. Nothing to copy.
   Manage these under **Settings → Connected apps**.
2. **API token.** Create one under **Settings → API tokens** and paste it into
   the agent's config as an `Authorization: Bearer <token>` header. For CLIs,
   scripts, and agents that can't do OAuth.

## Tools the agent gets

| Tool | What it does | Needs write access |
| --- | --- | --- |
| `list_projects` | Projects, their keys, and status names | |
| `list_items` | Filter by project, type, open, or title search | |
| `get_item` | One item in full | |
| `create_item` | New task, bug, or feature | yes |
| `update_item` | Change fields or move to another status | yes |
| `add_comment` | Comment on an item | yes |
| `create_project` | New project with default statuses | yes |

There is deliberately **no delete tool**. Deleting stays in the app (or the
REST API with a write token).

---

## Claude app (claude.ai, Desktop, iPhone/Android)

1. In Claude, open **Settings → Connectors → Add custom connector**.
2. Name: `Tracker`. URL: `https://tracker.example.com/api/mcp`.
3. Leave the advanced OAuth settings empty and click **Add**, then **Connect**.
4. Your tracker's sign-in page opens. Sign in with Google, pick **Read and
   write** (or **Read only**), and click **Approve**.

Connectors added on claude.ai also show up in the Claude Desktop and mobile
apps.

## Claude Code

Sign in through the browser (recommended):

```bash
claude mcp add --transport http tracker https://tracker.example.com/api/mcp
# then inside Claude Code run /mcp and choose "Authenticate"
```

Or use an API token:

```bash
claude mcp add --transport http tracker https://tracker.example.com/api/mcp \
  --header "Authorization: Bearer ptb_xxx"
```

## Gemini CLI

Add to `~/.gemini/settings.json`:

```json
{
  "mcpServers": {
    "tracker": {
      "httpUrl": "https://tracker.example.com/api/mcp",
      "headers": {
        "Authorization": "Bearer ptb_xxx"
      }
    }
  }
}
```

Check it with `/mcp` inside Gemini CLI.

## Cursor, VS Code, Windsurf, and other MCP clients

Most clients take a URL plus headers, for example Cursor's `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "tracker": {
      "url": "https://tracker.example.com/api/mcp",
      "headers": { "Authorization": "Bearer ptb_xxx" }
    }
  }
}
```

Clients that only launch local (stdio) servers can bridge with `mcp-remote`:

```json
{
  "mcpServers": {
    "tracker": {
      "command": "npx",
      "args": [
        "-y", "mcp-remote", "https://tracker.example.com/api/mcp",
        "--header", "Authorization:Bearer ${TRACKER_TOKEN}"
      ],
      "env": { "TRACKER_TOKEN": "ptb_xxx" }
    }
  }
}
```

The older stdio server in this repo (`npm run mcp`, see the README) still works
too.

## Agents without MCP (Gemini API function calling, ChatGPT actions, scripts)

Call the REST API directly with a token:

```bash
curl -H "Authorization: Bearer ptb_xxx" \
  "https://tracker.example.com/api/v1/items?open=true&q=login"

curl -X POST -H "Authorization: Bearer ptb_xxx" -H "Content-Type: application/json" \
  -d '{"project":"APP","title":"Login button broken","type":"BUG","priority":"HIGH"}' \
  https://tracker.example.com/api/v1/items
```

The endpoints are listed in the README.

---

## Security

- **Owner-only approval.** OAuth connections can only be approved by someone who
  signs in with an allowed Google account. Registering an app grants nothing by
  itself, and the consent screen shows which app is asking and where it will
  return to.
- **PKCE required**, one-time authorization codes (5 minutes, single use; a
  reused code revokes what it issued), 1-hour access tokens, and rotating
  refresh tokens.
- **Least privilege.** New API tokens default to **read only** and a 90-day
  expiry. Write access must be chosen explicitly. Read-only connections don't
  even see the write tools. Tokens created before this change keep full access;
  revoke and recreate them to narrow them.
- **Revocable.** Revoke a token under **API tokens**, or disconnect an app under
  **Connected apps**. Either takes effect on the next request.
- **Hashed.** Tokens, refresh tokens, and codes are stored only as SHA-256
  hashes.
- **Rate limited.** 120 requests per minute per token; 20 failed auth attempts
  per minute per IP before further attempts are refused; OAuth registration
  and token endpoints are throttled per IP.
- **Cross-site browser requests are refused** on `/api/mcp` (Origin check).
- **Internet-facing.** `/api/mcp`, `/api/v1`, `/api/oauth/*`, and
  `/.well-known/*` are reachable through the Cloudflare tunnel by design. If you
  put Cloudflare Access in front of the site, add a bypass for those paths or
  agents won't be able to reach them. The rest of the app stays behind Google
  sign-in.
- **Set `AUTH_URL`** to your public URL (e.g. `https://tracker.example.com`) in
  production so the OAuth metadata advertises the exact address agents use.
