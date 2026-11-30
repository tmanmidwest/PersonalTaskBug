import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { prisma } from "@/lib/prisma";
import { generateToken, hashToken, SCOPE_READ, SCOPE_WRITE } from "@/lib/tokens";

/**
 * A minimal OAuth 2.1 authorization server, just enough for MCP clients such
 * as Claude's connectors (claude.ai, Desktop, mobile): Dynamic Client
 * Registration, the authorization-code flow with mandatory PKCE (S256), and
 * rotating refresh tokens. Sign-in and consent happen in the app with the
 * owner's Google login, so nobody else can approve a connection.
 *
 * Access tokens are ordinary ApiToken rows (hashed, revocable, scoped) linked
 * to an OAuthGrant, so the REST API and MCP endpoint check them the same way
 * as hand-made tokens.
 */

export const OAUTH_SCOPES = [SCOPE_READ, SCOPE_WRITE] as const;
export const ACCESS_TOKEN_TTL_SEC = 60 * 60; // 1 hour
export const CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes

/**
 * The public origin the app is reached at (e.g. https://tracker.example.com).
 * Uses AUTH_URL when set; otherwise the forwarded host/proto headers the
 * Cloudflare tunnel sets. OAuth metadata must use the exact URL clients see.
 */
export function publicOrigin(req: Request): string {
  const configured = process.env.AUTH_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through to headers
    }
  }
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto =
    h.get("x-forwarded-proto")?.split(",")[0]?.trim() ??
    new URL(req.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

export function mcpResourceUrl(origin: string) {
  return `${origin}/api/mcp`;
}

export function protectedResourceMetadata(origin: string) {
  return {
    resource: mcpResourceUrl(origin),
    authorization_servers: [origin],
    scopes_supported: [...OAUTH_SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "Task & Bug Tracker",
  };
}

export function authorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [...OAUTH_SCOPES],
  };
}

/** The WWW-Authenticate header that points MCP clients at our metadata. */
export function mcpChallenge(origin: string) {
  return `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp", scope="${OAUTH_SCOPES.join(" ")}"`;
}

/**
 * Redirect URIs we accept at registration: https anywhere, or http only on a
 * loopback address (used by CLI clients like Claude Code). No fragments, no
 * custom schemes.
 */
export function isAllowedRedirectUri(uri: string): boolean {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.hash) return false;
  if (u.protocol === "https:") return true;
  if (u.protocol === "http:") {
    return ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  }
  return false;
}

/**
 * Exact match, except that loopback redirects may use any port (RFC 8252
 * §7.3) since CLI clients pick a free port at runtime.
 */
export function redirectUriMatches(registered: string[], uri: string) {
  if (registered.includes(uri)) return true;
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.protocol !== "http:") return false;
  return registered.some((r) => {
    try {
      const reg = new URL(r);
      return (
        reg.protocol === "http:" &&
        reg.hostname === u.hostname &&
        reg.pathname === u.pathname &&
        ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
      );
    } catch {
      return false;
    }
  });
}

/** Parses a space-separated scope string into the scopes we support. */
export function parseScopes(scope: string | null | undefined): string[] {
  const requested = (scope ?? "").split(/\s+/).filter(Boolean);
  const known = requested.filter((s) =>
    (OAUTH_SCOPES as readonly string[]).includes(s),
  );
  // No (known) scope asked for: default to read + write, which the owner can
  // narrow to read-only on the consent screen.
  return known.length ? Array.from(new Set(known)) : [...OAUTH_SCOPES];
}

export function verifyPkce(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  const computed = createHash("sha256").update(verifier).digest("base64url");
  const a = Buffer.from(computed);
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

function randomSecret(prefix: string) {
  return prefix + randomBytes(32).toString("base64url");
}

export async function issueAuthorizationCode(input: {
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: string[];
  resource: string | null;
}) {
  const code = randomSecret("ptbc_");
  await prisma.oAuthCode.create({
    data: {
      ...input,
      codeHash: hashToken(code),
      expiresAt: new Date(Date.now() + CODE_TTL_MS),
    },
  });
  return code;
}

async function mintAccessToken(grant: {
  id: string;
  userId: string;
  scopes: string[];
  client: { name: string };
}) {
  const { raw, tokenHash, prefix } = generateToken();
  await prisma.apiToken.create({
    data: {
      userId: grant.userId,
      grantId: grant.id,
      name: `${grant.client.name} (connected app)`,
      tokenHash,
      prefix,
      scopes: grant.scopes,
      expiresAt: new Date(Date.now() + ACCESS_TOKEN_TTL_SEC * 1000),
    },
  });
  return raw;
}

function tokenResponse(access: string, refresh: string, scopes: string[]) {
  return {
    access_token: access,
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_TTL_SEC,
    refresh_token: refresh,
    scope: scopes.join(" "),
  };
}

export class OAuthError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export async function exchangeCode(input: {
  code: string;
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
}) {
  const row = await prisma.oAuthCode.findUnique({
    where: { codeHash: hashToken(input.code) },
    include: { client: true },
  });
  if (!row || row.expiresAt.getTime() < Date.now()) {
    throw new OAuthError("invalid_grant", "Code is invalid or expired.");
  }
  if (row.usedAt) {
    // A replayed code means it may have leaked: revoke what was issued from
    // it (the grant this client got for this user after the code was made).
    const issued = await prisma.oAuthGrant.findMany({
      where: {
        clientId: row.clientId,
        userId: row.userId,
        revokedAt: null,
        createdAt: { gte: row.createdAt },
      },
      select: { id: true },
    });
    for (const g of issued) await revokeGrant(g.id);
    throw new OAuthError("invalid_grant", "Code was already used.");
  }
  if (row.clientId !== input.clientId || row.redirectUri !== input.redirectUri) {
    throw new OAuthError("invalid_grant", "Code does not match this client.");
  }
  if (!verifyPkce(input.codeVerifier, row.codeChallenge)) {
    throw new OAuthError("invalid_grant", "PKCE verification failed.");
  }

  // Mark used atomically so two concurrent exchanges can't both succeed.
  const claimed = await prisma.oAuthCode.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (claimed.count !== 1) {
    throw new OAuthError("invalid_grant", "Code was already used.");
  }

  const refresh = randomSecret("ptbr_");
  const grant = await prisma.oAuthGrant.create({
    data: {
      clientId: row.clientId,
      userId: row.userId,
      scopes: row.scopes,
      refreshTokenHash: hashToken(refresh),
      lastUsedAt: new Date(),
    },
    include: { client: true },
  });
  const access = await mintAccessToken(grant);
  return tokenResponse(access, refresh, grant.scopes);
}

export async function refreshGrant(input: {
  refreshToken: string;
  clientId: string;
}) {
  const grant = await prisma.oAuthGrant.findUnique({
    where: { refreshTokenHash: hashToken(input.refreshToken) },
    include: { client: true },
  });
  if (!grant || grant.revokedAt || grant.clientId !== input.clientId) {
    throw new OAuthError("invalid_grant", "Refresh token is invalid.");
  }

  // Rotate: the old refresh token stops working the moment this succeeds.
  const refresh = randomSecret("ptbr_");
  const rotated = await prisma.oAuthGrant.updateMany({
    where: { id: grant.id, refreshTokenHash: grant.refreshTokenHash },
    data: { refreshTokenHash: hashToken(refresh), lastUsedAt: new Date() },
  });
  if (rotated.count !== 1) {
    throw new OAuthError("invalid_grant", "Refresh token is invalid.");
  }

  // Tidy up this grant's expired access tokens so rows don't pile up.
  await prisma.apiToken.deleteMany({
    where: { grantId: grant.id, expiresAt: { lt: new Date() } },
  });

  const access = await mintAccessToken(grant);
  return tokenResponse(access, refresh, grant.scopes);
}

/** RFC 7009 revocation: accepts a refresh or access token. Never errors. */
export async function revokeToken(token: string) {
  const hash = hashToken(token);
  const grant = await prisma.oAuthGrant.findUnique({
    where: { refreshTokenHash: hash },
  });
  if (grant) {
    await revokeGrant(grant.id);
    return;
  }
  await prisma.apiToken.updateMany({
    where: { tokenHash: hash, grantId: { not: null }, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeGrant(grantId: string) {
  const now = new Date();
  await prisma.$transaction([
    prisma.oAuthGrant.update({
      where: { id: grantId },
      data: { revokedAt: now },
    }),
    prisma.apiToken.updateMany({
      where: { grantId, revokedAt: null },
      data: { revokedAt: now },
    }),
  ]);
}
