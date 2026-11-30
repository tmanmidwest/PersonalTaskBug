import { NextResponse } from "next/server";
import { handleApi } from "@/lib/api-auth";
import {
  opListProjects,
  createProjectSchema,
  opCreateProject,
} from "@/server/api/ops";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return handleApi(req, async (user) => {
    return NextResponse.json(await opListProjects(user.id));
  });
}

export function POST(req: Request) {
  return handleApi(req, async (user) => {
    const body = createProjectSchema.parse(await req.json());
    return NextResponse.json(await opCreateProject(user.id, body), {
      status: 201,
    });
  });
}
