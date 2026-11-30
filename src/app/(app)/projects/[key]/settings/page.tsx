import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { StatusManager } from "@/components/status-manager";
import { LabelManager } from "@/components/label-manager";
import {
  ProjectDangerZone,
  ProjectDetailsForm,
} from "@/components/project-manager";

export const dynamic = "force-dynamic";

export default async function ProjectSettingsPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const user = await requireUser();
  const { key } = await params;

  const project = await prisma.project.findFirst({
    where: { ownerId: user.id, key: key.toUpperCase() },
    include: {
      statuses: { orderBy: { position: "asc" } },
      labels: { orderBy: { name: "asc" } },
      _count: { select: { items: true } },
    },
  });
  if (!project) notFound();

  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <Link
        href={`/projects/${project.key}`}
        className="text-sm text-slate-500 hover:text-slate-800"
      >
        ← Back to {project.name}
      </Link>
      <h1 className="mb-6 mt-2 flex items-center gap-2 text-2xl font-bold">
        {project.name} settings
        {project.archived && (
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-500">
            Archived
          </span>
        )}
      </h1>

      <div className="space-y-5">
        <ProjectDetailsForm project={project} />
        <StatusManager projectId={project.id} statuses={project.statuses} />
        <LabelManager projectId={project.id} labels={project.labels} />
        <ProjectDangerZone project={project} itemCount={project._count.items} />
      </div>
    </div>
  );
}
