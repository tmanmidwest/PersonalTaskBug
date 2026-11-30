import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import {
  redirectUriMatches,
  parseScopes,
  mcpResourceUrl,
} from "@/lib/oauth";
import { SCOPE_WRITE } from "@/lib/tokens";
import { answerAuthorization } from "@/server/actions/oauth";

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;

function one(p: Params, k: string): string {
  const v = p[k];
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-500 via-indigo-500 to-fuchsia-500 p-6">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-xl">
        {children}
      </div>
    </main>
  );
}

function Problem({ message }: { message: string }) {
  return (
    <Shell>
      <h1 className="mb-2 text-lg font-bold text-slate-900">
        Can&apos;t connect this app
      </h1>
      <p className="text-sm text-slate-600">{message}</p>
    </Shell>
  );
}

/**
 * OAuth consent screen. Reached from an app such as Claude's connector; the
 * middleware has already made sure the owner is signed in with Google.
 */
export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const user = await requireUser();
  const p = await searchParams;

  const clientId = one(p, "client_id");
  const redirectUri = one(p, "redirect_uri");
  const client = clientId
    ? await prisma.oAuthClient.findUnique({ where: { clientId } })
    : null;

  // Without a known client and a registered redirect we must not redirect
  // anywhere (that would be an open redirect), so show the problem here.
  if (!client) return <Problem message="This app isn't registered. Try adding it again from the app you're connecting." />;
  if (!redirectUriMatches(client.redirectUris, redirectUri)) {
    return <Problem message="The app sent a return address it didn't register." />;
  }

  const state = one(p, "state") || undefined;
  const fail = (error: string, description: string) => {
    const u = new URL(redirectUri);
    u.searchParams.set("error", error);
    u.searchParams.set("error_description", description);
    if (state) u.searchParams.set("state", state);
    redirect(u.toString());
  };

  if (one(p, "response_type") !== "code") {
    fail("unsupported_response_type", "Only response_type=code is supported.");
  }
  const challenge = one(p, "code_challenge");
  if (one(p, "code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) {
    fail("invalid_request", "PKCE with S256 is required.");
  }

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto")?.split(",")[0] ?? "https";
  const origin = process.env.AUTH_URL
    ? new URL(process.env.AUTH_URL).origin
    : `${proto}://${host}`;
  const resource = one(p, "resource");
  if (resource && resource !== mcpResourceUrl(origin) && resource !== origin) {
    fail("invalid_target", "Unknown resource.");
  }

  const wantsWrite = parseScopes(one(p, "scope")).includes(SCOPE_WRITE);
  const returnHost = new URL(redirectUri).host;

  return (
    <Shell>
      <div className="mb-5 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500 text-2xl">
          🔌
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          Connect {client.name}?
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Signed in as {user.email}
        </p>
      </div>

      <div className="mb-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
        <p>
          <span className="font-semibold">{client.name}</span> wants to use your
          tracker through its MCP connection. It will return to{" "}
          <span className="font-mono text-slate-900">{returnHost}</span>.
        </p>
        <p className="mt-2 text-xs text-slate-500">
          Only approve this if you just started connecting this app yourself.
          You can disconnect it any time under Settings → Connected apps.
        </p>
      </div>

      <form action={answerAuthorization} className="space-y-4">
        <input type="hidden" name="client_id" value={clientId} />
        <input type="hidden" name="redirect_uri" value={redirectUri} />
        <input type="hidden" name="code_challenge" value={challenge} />
        <input type="hidden" name="state" value={state ?? ""} />
        <input type="hidden" name="resource" value={resource} />

        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-medium text-slate-500">
            Access
          </legend>
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm">
            <input
              type="radio"
              name="access"
              value="write"
              defaultChecked={wantsWrite}
              className="mt-0.5"
            />
            <span>
              <span className="font-medium">Read and write</span>
              <span className="block text-xs text-slate-500">
                See projects and items, create and update items, add comments,
                create projects. It can&apos;t delete anything.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm">
            <input
              type="radio"
              name="access"
              value="read"
              defaultChecked={!wantsWrite}
              className="mt-0.5"
            />
            <span>
              <span className="font-medium">Read only</span>
              <span className="block text-xs text-slate-500">
                See projects and items, but change nothing.
              </span>
            </span>
          </label>
        </fieldset>

        <div className="flex gap-2">
          <button
            type="submit"
            name="decision"
            value="deny"
            className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            name="decision"
            value="approve"
            className="flex-1 rounded-xl bg-brand-500 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-600"
          >
            Approve
          </button>
        </div>
      </form>
    </Shell>
  );
}
