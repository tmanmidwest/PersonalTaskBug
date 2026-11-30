import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { toolsFor, isWriteTool } from "@/mcp/tools";
import type { ApiCaller } from "@/lib/api-auth";
import {
  listItemsSchema,
  opListItems,
  opGetItem,
  createItemSchema,
  opCreateItem,
  updateItemSchema,
  opUpdateItem,
  addCommentSchema,
  opAddComment,
  opListProjects,
  createProjectSchema,
  opCreateProject,
} from "@/server/api/ops";

const idSchema = z.object({ id: z.string().min(1).max(64) });

/**
 * Runs one tool call for an authenticated caller, straight against the shared
 * API operations (no HTTP hop). Write tools are refused for read-only tokens.
 */
export async function runTool(
  caller: ApiCaller,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  if (isWriteTool(name) && !caller.canWrite) {
    throw new Error("This connection is read-only.");
  }
  const userId = caller.user.id;
  switch (name) {
    case "list_projects":
      return opListProjects(userId);
    case "list_items":
      return opListItems(userId, listItemsSchema.parse(args));
    case "get_item":
      return opGetItem(userId, idSchema.parse(args).id);
    case "create_item":
      return opCreateItem(userId, createItemSchema.parse(args));
    case "update_item": {
      const { id } = idSchema.parse(args);
      const { id: _id, ...patch } = args;
      return opUpdateItem(userId, id, updateItemSchema.parse(patch));
    }
    case "add_comment": {
      const { id } = idSchema.parse(args);
      const { body } = addCommentSchema.parse(args);
      return opAddComment(userId, id, body);
    }
    case "create_project":
      return opCreateProject(userId, createProjectSchema.parse(args));
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function errorText(e: unknown): string {
  if (e instanceof z.ZodError) {
    return (
      "Invalid arguments: " +
      e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")
    );
  }
  return e instanceof Error ? e.message : "Error";
}

/** A fresh MCP server bound to one caller (the endpoint is stateless). */
export function createRemoteMcpServer(caller: ApiCaller) {
  const server = new Server(
    { name: "personal-task-bug-tracker", version: "0.2.0" },
    {
      capabilities: { tools: {} },
      instructions:
        "Personal task and bug/feature tracker. Call list_projects first to learn project keys and status names, then list_items / create_item / update_item. Item ids come from list_items.",
    },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: toolsFor(caller.canWrite),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    try {
      const result = await runTool(
        caller,
        req.params.name,
        (req.params.arguments ?? {}) as Record<string, unknown>,
      );
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
      };
    } catch (e) {
      return {
        content: [{ type: "text" as const, text: errorText(e) }],
        isError: true,
      };
    }
  });

  return server;
}
