"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import {
  issueAuthorizationCode,
  redirectUriMatches,
  revokeGrant,
  OAUTH_SCOPES,
} from "@/lib/oauth";
import { SCOPE_READ, SCOPE_WRITE } from "@/lib/tokens";

function withParams(uri: string, params: Record<string, string | undefined>) {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) u.searchParams.set(k, v);
  }
  return u.toString();
}

/**
 * The owner's answer on the consent screen. Everything is re-validated here
 * from the database; the hidden form fields are never trusted on their own.
 */
export async function answerAuthorization(formData: FormData) {
  const user = await requireUser();
  const get = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" ? v : "";
  };

  const clientId = get("client_id");
  const redirectUri = get("redirect_uri");
  const state = get("state") || undefined;

  const client = await prisma.oAuthClient.findUnique({ where: { clientId } });
  if (!client || !redirectUriMatches(client.redirectUris, redirectUri)) {
    throw new Error("Unknown app or redirect address.");
  }

  if (get("decision") !== "approve") {
    redirect(
      withParams(redirectUri, {
        error: "access_denied",
        error_description: "The owner declined the request.",
        state,
      }),
    );
  }

  const challenge = get("code_challenge");
  if (!/^[A-Za-z0-9_-]{43}$/.test(challenge)) {
    throw new Error("Invalid PKCE challenge.");
  }

  // The owner can narrow access to read-only, never widen past what's known.
  const scopes =
    get("access") === "read" ? [SCOPE_READ] : [SCOPE_READ, SCOPE_WRITE];
  if (!scopes.every((s) => (OAUTH_SCOPES as readonly string[]).includes(s))) {
    throw new Error("Invalid scope.");
  }

  const code = await issueAuthorizationCode({
    clientId,
    userId: user.id,
    redirectUri,
    codeChallenge: challenge,
    scopes,
    resource: get("resource") || null,
  });

  redirect(withParams(redirectUri, { code, state }));
}

export async function revokeConnectedApp(grantId: string) {
  const user = await requireUser();
  const grant = await prisma.oAuthGrant.findFirst({
    where: { id: grantId, userId: user.id },
  });
  if (!grant) throw new Error("Connection not found.");
  await revokeGrant(grant.id);
  revalidatePath("/settings");
}
