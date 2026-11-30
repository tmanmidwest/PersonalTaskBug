import { z } from "zod";
import { ItemType, Priority } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import {
  listItems,
  createItem,
  getItem,
  updateItem,
  deleteItem,
} from "@/server/services/items";
import {
  listProjects,
  createProject,
  getProjectByKey,
} from "@/server/services/projects";
import { addComment } from "@/server/services/comments";
import { serializeItem, serializeProject } from "@/server/api/serialize";

/**
 * Validated, serialized API operations. Both the REST routes (/api/v1) and the
 * remote MCP endpoint (/api/mcp) call these, so inputs are checked the same
 * way and responses have the same shape no matter how an agent connects.
 */

const ITEM_INCLUDE = {
  project: { select: { key: true, name: true } },
  status: { select: { name: true, color: true } },
  labels: { select: { name: true } },
} as const;

async function loadItem(userId: string, id: string) {
  await getItem(userId, id); // ownership check
  const item = await prisma.item.findUnique({
    where: { id },
    include: ITEM_INCLUDE,
  });
  if (!item) throw new ApiError(404, "Item not found.");
  return serializeItem(item);
}

export const listItemsSchema = z.object({
  project: z.string().max(10).optional(),
  type: z.nativeEnum(ItemType).optional(),
  open: z.boolean().optional(),
  q: z.string().trim().max(200).optional(),
  limit: z.number().int().min(1).max(500).optional(),
});

export async function opListItems(
  userId: string,
  input: z.infer<typeof listItemsSchema>,
) {
  const items = await listItems(userId, {
    projectKey: input.project,
    type: input.type,
    open: input.open,
    q: input.q,
    limit: input.limit,
  });
  return { items: items.map(serializeItem) };
}

export async function opGetItem(userId: string, id: string) {
  return { item: await loadItem(userId, id) };
}

export const createItemSchema = z.object({
  project: z.string().min(1).max(10), // project key
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().max(10000).optional(),
  type: z.nativeEnum(ItemType).optional(),
  priority: z.nativeEnum(Priority).optional(),
  dueDate: z.string().datetime({ offset: true }).optional(),
});

export async function opCreateItem(
  userId: string,
  input: z.infer<typeof createItemSchema>,
) {
  const project = await getProjectByKey(userId, input.project);
  if (!project) throw new ApiError(404, `Project "${input.project}" not found.`);

  const created = await createItem(userId, {
    projectId: project.id,
    title: input.title,
    description: input.description,
    type: input.type,
    priority: input.priority,
    dueDate: input.dueDate ? new Date(input.dueDate) : null,
  });
  return { item: await loadItem(userId, created.id) };
}

export const updateItemSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().trim().max(10000).nullable().optional(),
  type: z.nativeEnum(ItemType).optional(),
  priority: z.nativeEnum(Priority).optional(),
  status: z.string().max(80).nullable().optional(), // status name
  dueDate: z.string().datetime({ offset: true }).nullable().optional(),
});

export async function opUpdateItem(
  userId: string,
  id: string,
  input: z.infer<typeof updateItemSchema>,
) {
  const current = await getItem(userId, id);

  // Resolve status name -> id within the item's project.
  let statusId: string | null | undefined;
  if (input.status !== undefined) {
    if (input.status === null) {
      statusId = null;
    } else {
      const status = await prisma.status.findFirst({
        where: {
          projectId: current.projectId,
          name: { equals: input.status, mode: "insensitive" },
        },
      });
      if (!status) {
        throw new ApiError(400, `No status "${input.status}" in this project.`);
      }
      statusId = status.id;
    }
  }

  await updateItem(userId, id, {
    title: input.title,
    description: input.description,
    type: input.type,
    priority: input.priority,
    statusId,
    dueDate:
      input.dueDate === undefined
        ? undefined
        : input.dueDate
          ? new Date(input.dueDate)
          : null,
  });

  return { item: await loadItem(userId, id) };
}

export async function opDeleteItem(userId: string, id: string) {
  await deleteItem(userId, id);
  return { ok: true };
}

export const addCommentSchema = z.object({
  body: z.string().trim().min(1).max(10000),
});

export async function opAddComment(userId: string, id: string, body: string) {
  const comment = await addComment(userId, id, body);
  return {
    comment: {
      id: comment.id,
      body: comment.body,
      createdAt: comment.createdAt.toISOString(),
    },
  };
}

export async function opListProjects(userId: string) {
  const projects = await listProjects(userId);
  return { projects: projects.map(serializeProject) };
}

export const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  key: z
    .string()
    .trim()
    .min(1)
    .max(10)
    .regex(/^[A-Za-z0-9]+$/),
  description: z.string().trim().max(2000).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

export async function opCreateProject(
  userId: string,
  input: z.infer<typeof createProjectSchema>,
) {
  const project = await createProject(userId, input);
  return { project: serializeProject(project) };
}
