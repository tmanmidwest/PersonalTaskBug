import type { Tool } from "@modelcontextprotocol/sdk/types.js";

/**
 * The tracker's MCP tool definitions — the single source of truth shared by
 * the remote HTTP endpoint (/api/mcp, in the Next app) and the local stdio
 * server (src/mcp/server.ts). Keep this file free of server-only imports so
 * the stdio server can load it without Prisma or Next.
 */

const TYPE_ENUM = ["TASK", "BUG", "FEATURE"];
const PRIORITY_ENUM = ["LOW", "MEDIUM", "HIGH", "URGENT"];

export type TrackerTool = Tool & {
  /** True when the tool changes data. Hidden from read-only tokens. */
  write: boolean;
};

export const TOOLS: TrackerTool[] = [
  {
    name: "list_projects",
    description:
      "List all projects with their key, item count, and statuses. Call this first to learn valid project keys and status names.",
    inputSchema: { type: "object", properties: {} },
    annotations: { title: "List projects", readOnlyHint: true },
    write: false,
  },
  {
    name: "list_items",
    description:
      "List tasks, bugs, and features, newest and highest priority first. Filter by project key, type, open state, or a text search on the title.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string", description: "Project key, e.g. APP" },
        type: { type: "string", enum: TYPE_ENUM },
        open: {
          type: "boolean",
          description: "Only items not in a done status",
        },
        q: { type: "string", description: "Text to search for in titles" },
        limit: { type: "number", description: "Max results (default 100)" },
      },
    },
    annotations: { title: "List items", readOnlyHint: true },
    write: false,
  },
  {
    name: "get_item",
    description: "Get one item by id, including its description and labels.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Item id" } },
      required: ["id"],
    },
    annotations: { title: "Get item", readOnlyHint: true },
    write: false,
  },
  {
    name: "create_item",
    description:
      "Create a task, bug, or feature in a project. It starts in the project's default status.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string", description: "Project key, e.g. APP" },
        title: { type: "string" },
        description: { type: "string" },
        type: { type: "string", enum: TYPE_ENUM },
        priority: { type: "string", enum: PRIORITY_ENUM },
        dueDate: { type: "string", description: "ISO 8601 datetime" },
      },
      required: ["project", "title"],
    },
    annotations: {
      title: "Create item",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    },
    write: true,
  },
  {
    name: "update_item",
    description:
      "Update fields on an item, including moving it to another status (by status name from list_projects). Use the item id from list_items.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        description: { type: ["string", "null"] },
        type: { type: "string", enum: TYPE_ENUM },
        priority: { type: "string", enum: PRIORITY_ENUM },
        status: {
          type: ["string", "null"],
          description: "Status name in the item's project",
        },
        dueDate: {
          type: ["string", "null"],
          description: "ISO 8601 datetime, or null to clear",
        },
      },
      required: ["id"],
    },
    annotations: {
      title: "Update item",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
    write: true,
  },
  {
    name: "add_comment",
    description: "Add a comment to an item.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, body: { type: "string" } },
      required: ["id", "body"],
    },
    annotations: {
      title: "Add comment",
      readOnlyHint: false,
      destructiveHint: false,
    },
    write: true,
  },
  {
    name: "create_project",
    description:
      "Create a new project with the default statuses (To do, In progress, Done).",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        key: {
          type: "string",
          description: "Short uppercase key, letters and digits, e.g. APP",
        },
        description: { type: "string" },
      },
      required: ["name", "key"],
    },
    annotations: {
      title: "Create project",
      readOnlyHint: false,
      destructiveHint: false,
    },
    write: true,
  },
];

/** Strips the internal `write` flag for the wire. */
export function toolsFor(canWrite: boolean): Tool[] {
  return TOOLS.filter((t) => canWrite || !t.write).map(
    ({ write: _write, ...tool }) => tool,
  );
}

export function isWriteTool(name: string): boolean {
  return TOOLS.find((t) => t.name === name)?.write ?? false;
}
