import { NextResponse } from "next/server";
import { publicOrigin, protectedResourceMetadata } from "@/lib/oauth";

export const dynamic = "force-dynamic";

const CORS = { "Access-Control-Allow-Origin": "*" };

// RFC 9728 protected resource metadata for the MCP endpoint. Served at both
// /.well-known/oauth-protected-resource and .../api/mcp (path-suffixed form).
export function GET(req: Request) {
  return NextResponse.json(protectedResourceMetadata(publicOrigin(req)), {
    headers: CORS,
  });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
