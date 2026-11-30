import { NextResponse } from "next/server";
import { publicOrigin, authorizationServerMetadata } from "@/lib/oauth";

export const dynamic = "force-dynamic";

const CORS = { "Access-Control-Allow-Origin": "*" };

// RFC 8414 authorization server metadata.
export function GET(req: Request) {
  return NextResponse.json(authorizationServerMetadata(publicOrigin(req)), {
    headers: CORS,
  });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
