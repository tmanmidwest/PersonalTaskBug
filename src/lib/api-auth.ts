import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { prisma } from "@/lib/prisma";
import { hashToken, tokenCanWrite } from "@/lib/tokens";
import { ApiError } from "@/lib/api-error";
import { rateLimit, isLimited, clientIp } from "@/lib/rate-limit";
import type { User } from "@prisma/client";

export { ApiError };

/** Requests allowed per token per minute (REST and MCP combined). */
const TOKEN_LIMIT_PER_MIN = 120;
/** Failed auth attempts allowed per IP per minute before we stop checking. */
const AUTH_FAIL_LIMIT_PER_MIN = 20;

export type ApiCaller = {
  user: User;
  tokenId: string;
  /** False for read-only tokens: they may only call GET / read tools. */
  canWrite: boolean;
};

/**
 * Authenticates a request via `Authorization: Bearer <token>`, applies rate
 * limits, and returns the owning user plus what the token may do. Throws an
 * ApiError on failure. Updates the token's lastUsedAt.
 */
export async function authenticateRequest(req: Request): Promise<ApiCaller> {
  const ip = clientIp(req);
  const failKey = `authfail:${ip}`;
  if (isLimited(failKey, AUTH_FAIL_LIMIT_PER_MIN)) {
    throw new ApiError(429, "Too many failed attempts. Try again later.");
  }
  const fail = (message: string) => {
    rateLimit(failKey, AUTH_FAIL_LIMIT_PER_MIN, 60_000);
    return new ApiError(401, message);
  };

  const header = req.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    throw fail("Missing or malformed Authorization header.");
  }

  const token = await prisma.apiToken.findUnique({
    where: { tokenHash: hashToken(match[1].trim()) },
    include: { user: true, grant: { select: { revokedAt: true } } },
  });

  if (!token || token.revokedAt || token.grant?.revokedAt) {
    throw fail("Invalid token.");
  }
  if (token.expiresAt && token.expiresAt.getTime() < Date.now()) {
    throw fail("Token expired.");
  }

  const limit = rateLimit(`token:${token.id}`, TOKEN_LIMIT_PER_MIN, 60_000);
  if (!limit.ok) {
    const err = new ApiError(429, "Rate limit exceeded. Slow down.");
    (err as ApiError & { retryAfter?: number }).retryAfter = limit.retryAfter;
    throw err;
  }

  // Best-effort usage timestamp; don't block the request on it.
  prisma.apiToken
    .update({ where: { id: token.id }, data: { lastUsedAt: new Date() } })
    .catch(() => {});

  return {
    user: token.user,
    tokenId: token.id,
    canWrite: tokenCanWrite(token.scopes),
  };
}

/** Turns an error into the JSON response the API returns. */
export function apiErrorResponse(e: unknown): Response {
  if (e instanceof ApiError) {
    const headers: Record<string, string> = {};
    const retryAfter = (e as ApiError & { retryAfter?: number }).retryAfter;
    if (retryAfter) headers["Retry-After"] = String(retryAfter);
    return NextResponse.json(
      { error: e.message },
      { status: e.status, headers },
    );
  }
  if (e instanceof ZodError) {
    return NextResponse.json(
      { error: "Invalid input.", issues: e.issues },
      { status: 400 },
    );
  }
  const message = e instanceof Error ? e.message : "Internal error.";
  // Ownership failures surface as "not found"; treat as 404, else 400.
  const status = /not found/i.test(message) ? 404 : 400;
  return NextResponse.json({ error: message }, { status });
}

/**
 * Runs an authenticated handler, turning errors into JSON responses. Any
 * method other than GET/HEAD needs a token with write access. Each route keeps
 * its own Next-standard signature and calls this with a closure.
 */
export async function handleApi(
  req: Request,
  fn: (user: User, caller: ApiCaller) => Promise<Response>,
): Promise<Response> {
  try {
    const caller = await authenticateRequest(req);
    if (!caller.canWrite && req.method !== "GET" && req.method !== "HEAD") {
      throw new ApiError(403, "This token is read-only.");
    }
    return await fn(caller.user, caller);
  } catch (e) {
    return apiErrorResponse(e);
  }
}
