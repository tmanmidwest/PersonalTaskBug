import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getAppConfig } from "@/lib/app-config";
import { TokenManager } from "@/components/token-manager";
import { CalendarSettings } from "@/components/calendar-settings";
import { AccessSettings } from "@/components/access-settings";
import { ConnectedApps } from "@/components/connected-apps";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUser();
  const config = await getAppConfig();
  const [tokens, googleAccount, grants] = await Promise.all([
    prisma.apiToken.findMany({
      // OAuth-issued tokens show up under Connected apps instead.
      where: { userId: user.id, revokedAt: null, grantId: null },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        prefix: true,
        scopes: true,
        lastUsedAt: true,
        expiresAt: true,
        createdAt: true,
      },
    }),
    prisma.account.findFirst({
      where: { userId: user.id, provider: "google" },
      select: { scope: true },
    }),
    prisma.oAuthGrant.findMany({
      where: { userId: user.id, revokedAt: null },
      orderBy: { createdAt: "desc" },
      include: { client: { select: { name: true } } },
    }),
  ]);

  const h = await headers();
  const origin = process.env.AUTH_URL
    ? new URL(process.env.AUTH_URL).origin
    : `${h.get("x-forwarded-proto")?.split(",")[0] ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const mcpUrl = `${origin}/api/mcp`;

  const calendarConnected = !!googleAccount?.scope?.includes("calendar");

  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="mb-1 text-2xl font-bold">Settings</h1>
      <p className="mb-6 text-sm text-slate-500">
        API access and integrations.
      </p>

      <div className="mb-6">
        <AccessSettings
          googleClientId={config.googleClientId ?? ""}
          allowedEmails={config.allowedEmails}
          maxUploadMb={config.maxUploadMb}
          hasSecret={!!config.googleClientSecret}
        />
      </div>

      <div className="mb-6">
        <CalendarSettings
          enabled={user.calendarSyncEnabled}
          calendarId={user.calendarId}
          connected={calendarConnected}
        />
      </div>

      <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
        <h2 className="mb-1 font-semibold text-slate-900">Connect an AI agent</h2>
        <p className="mb-3 text-xs text-slate-500">
          Claude, Gemini, and other MCP-capable agents can list, create, and
          update your items through this MCP endpoint:
        </p>
        <pre className="mb-3 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
          {mcpUrl}
        </pre>
        <ul className="list-disc space-y-1 pl-5 text-xs">
          <li>
            <span className="font-medium">Claude app (web, desktop, phone):</span>{" "}
            Settings → Connectors → Add custom connector, paste the URL above,
            then sign in and approve. No token needed.
          </li>
          <li>
            <span className="font-medium">Claude Code:</span>{" "}
            <code className="font-mono">
              claude mcp add --transport http tracker {mcpUrl}
            </code>{" "}
            (signs in the same way), or add{" "}
            <code className="font-mono">--header &quot;Authorization: Bearer &lt;token&gt;&quot;</code>.
          </li>
          <li>
            <span className="font-medium">Gemini CLI, Cursor, others:</span>{" "}
            use the URL with an <code className="font-mono">Authorization: Bearer</code>{" "}
            header and a token from below.
          </li>
          <li>
            <span className="font-medium">No MCP support:</span> call the REST
            API at <code className="font-mono">{origin}/api/v1</code> with a token.
          </li>
        </ul>
        <p className="mt-3 text-xs text-slate-500">
          Full guide with copy-paste configs: docs/AI-AGENTS.md in the repo.
        </p>
      </div>

      <div className="mb-6">
        <ConnectedApps
          grants={grants.map((g) => ({
            id: g.id,
            clientName: g.client.name,
            scopes: g.scopes,
            createdAt: g.createdAt,
            lastUsedAt: g.lastUsedAt,
          }))}
        />
      </div>

      <TokenManager tokens={tokens} />
    </div>
  );
}
