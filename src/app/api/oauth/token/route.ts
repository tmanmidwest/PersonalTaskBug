import { NextResponse } from "next/server";
import { exchangeCode, refreshGrant, OAuthError } from "@/lib/oauth";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store", Pragma: "no-cache" };

function error(code: string, description: string, status = 400) {
  return NextResponse.json(
    { error: code, error_description: description },
    { status, headers: NO_STORE },
  );
}

/** Reads form-encoded (the OAuth standard) or JSON bodies. */
async function readParams(req: Request): Promise<URLSearchParams> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const json = (await req.json()) as Record<string, unknown>;
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(json)) {
      if (typeof v === "string") p.set(k, v);
    }
    return p;
  }
  return new URLSearchParams(await req.text());
}

export async function POST(req: Request) {
  const limit = rateLimit(`oauth-token:${clientIp(req)}`, 30, 60_000);
  if (!limit.ok) return error("slow_down", "Too many requests.", 429);

  let p: URLSearchParams;
  try {
    p = await readParams(req);
  } catch {
    return error("invalid_request", "Unreadable request body.");
  }

  const clientId = p.get("client_id") ?? "";
  if (!clientId) return error("invalid_client", "client_id is required.", 401);

  try {
    switch (p.get("grant_type")) {
      case "authorization_code": {
        const code = p.get("code");
        const redirectUri = p.get("redirect_uri");
        const verifier = p.get("code_verifier");
        if (!code || !redirectUri || !verifier) {
          return error(
            "invalid_request",
            "code, redirect_uri, and code_verifier are required.",
          );
        }
        const tokens = await exchangeCode({
          code,
          clientId,
          redirectUri,
          codeVerifier: verifier,
        });
        return NextResponse.json(tokens, { headers: NO_STORE });
      }
      case "refresh_token": {
        const refreshToken = p.get("refresh_token");
        if (!refreshToken) {
          return error("invalid_request", "refresh_token is required.");
        }
        const tokens = await refreshGrant({ refreshToken, clientId });
        return NextResponse.json(tokens, { headers: NO_STORE });
      }
      default:
        return error("unsupported_grant_type", "Unsupported grant_type.");
    }
  } catch (e) {
    if (e instanceof OAuthError) return error(e.code, e.message, e.status);
    console.error("OAuth token error", e);
    return error("server_error", "Something went wrong.", 500);
  }
}
