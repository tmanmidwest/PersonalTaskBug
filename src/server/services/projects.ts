import { unlink } from "fs/promises";
import path from "path";
import { AttachmentKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { env } from "@/env";
import { removeItemCalendar } from "@/lib/google-calendar";

export type CreateProjectInput = {
  name: string;
  key: string;
  description?: string | null;
  color?: string;
};

const DEFAULT_STATUSES = [
  { name: "To do", color: "#64748b", position: 0, isDefault: true },
  { name: "In progress", color: "#3b82f6", position: 1 },
  { name: "Done", color: "#22c55e", position: 2, isDone: true },
];

export async function listProjects(userId: string) {
  return prisma.project.findMany({
    where: { ownerId: userId, archived: false },
    orderBy: { createdAt: "asc" },
    include: {
      statuses: { orderBy: { position: "asc" } },
      _count: { select: { items: true } },
    },
  });
}

export async function createProject(userId: string, input: CreateProjectInput) {
  const key = input.key.toUpperCase();
  const existing = await prisma.project.findUnique({
    where: { ownerId_key: { ownerId: userId, key } },
  });
  if (existing) throw new Error(`Project key "${key}" is already in use.`);

  return prisma.project.create({
    data: {
      name: input.name,
      key,
      description: input.description ?? null,
      color: input.color ?? "#6366f1",
      ownerId: userId,
      statuses: { create: DEFAULT_STATUSES },
    },
    include: { statuses: { orderBy: { position: "asc" } } },
  });
}

export async function getProjectByKey(userId: string, key: string) {
  return prisma.project.findFirst({
    where: { ownerId: userId, key: key.toUpperCase() },
    include: {
      statuses: { orderBy: { position: "asc" } },
      labels: { orderBy: { name: "asc" } },
    },
  });
}

async function ownedProject(userId: string, projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, ownerId: userId },
  });
  if (!project) throw new Error("Project not found.");
  return project;
}

export type UpdateProjectInput = {
  name?: string;
  description?: string | null;
  color?: string;
};

/** Edits a project's name, description, or color. The key never changes. */
export async function updateProject(
  userId: string,
  projectId: string,
  input: UpdateProjectInput,
) {
  const project = await ownedProject(userId, projectId);
  return prisma.project.update({
    where: { id: project.id },
    data: {
      name: input.name,
      description: input.description,
      color: input.color,
    },
  });
}

/** Archiving hides a project and its items from active views; nothing is lost. */
export async function setProjectArchived(
  userId: string,
  projectId: string,
  archived: boolean,
) {
  const project = await ownedProject(userId, projectId);
  return prisma.project.update({
    where: { id: project.id },
    data: { archived },
  });
}

/**
 * Permanently deletes a project and everything in it (items, statuses, labels,
 * comments, history, attachments). The caller must echo the project key back
 * as confirmation so a stray click or request can't wipe a project.
 * Best-effort cleanup of synced calendar events and uploaded files follows.
 */
export async function deleteProject(
  userId: string,
  projectId: string,
  confirmKey: string,
) {
  const project = await ownedProject(userId, projectId);
  if (confirmKey.trim().toUpperCase() !== project.key) {
    throw new Error(`Type ${project.key} to confirm deleting this project.`);
  }

  const [syncedItems, files] = await Promise.all([
    prisma.item.findMany({
      where: { projectId: project.id, calendarEventId: { not: null } },
      select: {
        id: true,
        title: true,
        description: true,
        dueDate: true,
        calendarEventId: true,
        number: true,
      },
    }),
    prisma.attachment.findMany({
      where: { item: { projectId: project.id }, kind: { not: AttachmentKind.LINK } },
      select: { url: true },
    }),
  ]);

  // Cascades to items, statuses, labels, comments, activity and attachments.
  await prisma.project.delete({ where: { id: project.id } });

  for (const item of syncedItems) {
    await removeItemCalendar(userId, { ...item, project: { key: project.key } });
  }

  const dir = path.resolve(env.UPLOAD_DIR);
  await Promise.all(
    files.map((f) =>
      // basename guards against path traversal, same as the download route.
      unlink(path.join(dir, path.basename(f.url))).catch(() => undefined),
    ),
  );

  return { key: project.key, name: project.name };
}
