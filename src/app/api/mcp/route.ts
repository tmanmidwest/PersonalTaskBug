import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticateRequest, apiErrorResponse, ApiError } from "@/lib/api-auth";
import { createRemoteMcpServer } from "@/mcp/remote";
import { publicOrigin, mcpChallenge } from "@/lib/oauth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Remote MCP endpoint (Streamable HTTP transport), for agents that connect
 * over the network: Claude connectors, Claude Code, Gemini CLI, Cursor, etc.
 *
 * Auth is a bearer token: either one minted in Settings → API tokens, or one
 * issued through the OAuth flow (what Claude's connector UI uses). Stateless:
 * each request gets its own server + transport, so there is no session state
 * to hijack and nothing to clean up.
 */
async function handle(req: Request): Promise<Response> {
  const origin = publicOrigin(req);

  // Browsers always send Origin; agents generally don't. Refuse cross-site
  // browser requests outright (DNS-rebinding / CSRF defence).
  const reqOrigin = req.headers.get("origin");
  if (reqOrigin && reqOrigin !== origin) {
    return Response.json({ error: "Origin not allowed." }, { status: 403 });
  }

  let caller;
  try {
    caller = await authenticateRequest(req);
  } catch (e) {
    const res = apiErrorResponse(e);
    if (e instanceof ApiError && e.status === 401) {
      // Point OAuth-capable clients at our metadata so they can sign in.
      res.headers.set("WWW-Authenticate", mcpChallenge(origin));
    }
    return res;
  }

  const server = createRemoteMcpServer(caller);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: 1024 * 1024,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req, {
      authInfo: {
        token: "",
        clientId: caller.tokenId,
        scopes: caller.canWrite ? ["read", "write"] : ["read"],
      },
    });
  } finally {
    // JSON-response mode has finished writing by now; release the pair.
    void transport.close().catch(() => {});
    void server.close().catch(() => {});
  }
}

export const POST = handle;

// Stateless server: no standalone SSE stream (GET) and no sessions to end
// (DELETE). The spec allows 405 for both; clients fall back to POST only.
function notAllowed() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
export const GET = notAllowed;
export const DELETE = notAllowed;
