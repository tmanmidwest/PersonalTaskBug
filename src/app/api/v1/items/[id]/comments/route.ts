import { NextResponse } from "next/server";
import { handleApi } from "@/lib/api-auth";
import { addCommentSchema, opAddComment } from "@/server/api/ops";

export const dynamic = "force-dynamic";

export function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handleApi(req, async (user) => {
    const { id } = await ctx.params;
    const { body } = addCommentSchema.parse(await req.json());
    return NextResponse.json(await opAddComment(user.id, id, body), {
      status: 201,
    });
  });
}
