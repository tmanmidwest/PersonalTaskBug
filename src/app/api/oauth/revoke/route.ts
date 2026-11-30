import { revokeToken } from "@/lib/oauth";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** RFC 7009 token revocation. Always answers 200, per the spec. */
export async function POST(req: Request) {
  const limit = rateLimit(`oauth-revoke:${clientIp(req)}`, 30, 60_000);
  if (!limit.ok) return new Response(null, { status: 429 });
  try {
    const p = new URLSearchParams(await req.text());
    const token = p.get("token");
    if (token) await revokeToken(token);
  } catch {
    // Ignore: revocation must not leak whether a token existed.
  }
  return new Response(null, { status: 200 });
}
