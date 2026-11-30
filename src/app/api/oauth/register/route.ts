import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isAllowedRedirectUri } from "@/lib/oauth";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({
  client_name: z.string().trim().max(100).optional(),
  redirect_uris: z.array(z.string().max(500)).min(1).max(10),
  token_endpoint_auth_method: z.string().optional(),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
});

/**
 * RFC 7591 Dynamic Client Registration. Registering a client grants nothing
 * by itself: every connection still needs the owner to sign in with Google
 * and approve it on the consent screen.
 */
export async function POST(req: Request) {
  const limit = rateLimit(`oauth-register:${clientIp(req)}`, 10, 60 * 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "slow_down", error_description: "Too many registrations." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  let body: z.infer<typeof schema>;
  try {
    body = schema.parse(await req.json());
  } catch {
    return NextResponse.json(
      { error: "invalid_client_metadata", error_description: "Invalid registration request." },
      { status: 400 },
    );
  }

  const bad = body.redirect_uris.find((u) => !isAllowedRedirectUri(u));
  if (bad) {
    return NextResponse.json(
      {
        error: "invalid_redirect_uri",
        error_description: "Redirect URIs must be https, or http on localhost.",
      },
      { status: 400 },
    );
  }
  if (
    body.token_endpoint_auth_method &&
    body.token_endpoint_auth_method !== "none"
  ) {
    return NextResponse.json(
      {
        error: "invalid_client_metadata",
        error_description: "Only public clients (token_endpoint_auth_method=none) are supported.",
      },
      { status: 400 },
    );
  }

  const clientId = "ptbapp_" + randomBytes(16).toString("base64url");
  const client = await prisma.oAuthClient.create({
    data: {
      clientId,
      name: body.client_name || "Unnamed app",
      redirectUris: body.redirect_uris,
    },
  });

  return NextResponse.json(
    {
      client_id: client.clientId,
      client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
      client_name: client.name,
      redirect_uris: client.redirectUris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
    { status: 201 },
  );
}
