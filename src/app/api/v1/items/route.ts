import { NextResponse } from "next/server";
import { handleApi } from "@/lib/api-auth";
import {
  listItemsSchema,
  opListItems,
  createItemSchema,
  opCreateItem,
} from "@/server/api/ops";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return handleApi(req, async (user) => {
    const url = new URL(req.url);
    const p = url.searchParams;
    const type = p.get("type");
    const input = listItemsSchema.parse({
      project: p.get("project") ?? undefined,
      type: type || undefined,
      open: p.get("open") === "true" ? true : undefined,
      q: p.get("q") ?? undefined,
      limit: p.get("limit") ? Number(p.get("limit")) : undefined,
    });
    return NextResponse.json(await opListItems(user.id, input));
  });
}

export function POST(req: Request) {
  return handleApi(req, async (user) => {
    const body = createItemSchema.parse(await req.json());
    return NextResponse.json(await opCreateItem(user.id, body), {
      status: 201,
    });
  });
}
