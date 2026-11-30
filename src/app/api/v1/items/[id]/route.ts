import { NextResponse } from "next/server";
import { handleApi } from "@/lib/api-auth";
import {
  opGetItem,
  updateItemSchema,
  opUpdateItem,
  opDeleteItem,
} from "@/server/api/ops";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export function GET(req: Request, ctx: Ctx) {
  return handleApi(req, async (user) => {
    const { id } = await ctx.params;
    return NextResponse.json(await opGetItem(user.id, id));
  });
}

export function PATCH(req: Request, ctx: Ctx) {
  return handleApi(req, async (user) => {
    const { id } = await ctx.params;
    const body = updateItemSchema.parse(await req.json());
    return NextResponse.json(await opUpdateItem(user.id, id, body));
  });
}

export function DELETE(req: Request, ctx: Ctx) {
  return handleApi(req, async (user) => {
    const { id } = await ctx.params;
    return NextResponse.json(await opDeleteItem(user.id, id));
  });
}
