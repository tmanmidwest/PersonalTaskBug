import { ItemType, Prisma, Priority } from "@prisma/client";

/**
 * Filters for the "All items" list (/). The dashboard links here with these
 * query params so each count or bar opens the exact items behind it.
 */
export type ItemFilters = {
  state: "open" | "done" | "all";
  type?: ItemType;
  priority?: Priority;
  project?: string; // project key, upper-case
  due?: "overdue" | "week";
};

type RawParams = Record<string, string | string[] | undefined>;

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export function parseItemFilters(params: RawParams): ItemFilters {
  const type = first(params.type);
  const priority = first(params.priority);
  const project = first(params.project);
  const due = first(params.due);
  const state = first(params.state);
  return {
    state: state === "done" || state === "all" ? state : "open",
    type: type && type in ItemType ? (type as ItemType) : undefined,
    priority: priority && priority in Priority ? (priority as Priority) : undefined,
    project:
      project && /^[A-Za-z0-9_-]{1,20}$/.test(project)
        ? project.toUpperCase()
        : undefined,
    due: due === "overdue" || due === "week" ? due : undefined,
  };
}

/** Start of today and 7 days later, in the server's time zone. */
export function dueWindow(now = new Date()) {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const weekAhead = new Date(startOfToday);
  weekAhead.setDate(weekAhead.getDate() + 7);
  return { startOfToday, weekAhead };
}

export const OPEN_WHERE: Prisma.ItemWhereInput = {
  OR: [{ status: null }, { status: { isDone: false } }],
};

export function itemFiltersWhere(
  ownerId: string,
  f: ItemFilters,
): Prisma.ItemWhereInput {
  const { startOfToday, weekAhead } = dueWindow();
  // Archived projects are put away, so their items stay out of the list,
  // unless that project is asked for by key.
  const and: Prisma.ItemWhereInput[] = [
    { project: f.project ? { ownerId } : { ownerId, archived: false } },
  ];
  if (f.state === "open") and.push(OPEN_WHERE);
  if (f.state === "done") and.push({ status: { isDone: true } });
  if (f.type) and.push({ type: f.type });
  if (f.priority) and.push({ priority: f.priority });
  if (f.project) and.push({ project: { key: f.project } });
  if (f.due === "overdue") and.push({ dueDate: { lt: startOfToday } });
  if (f.due === "week")
    and.push({ dueDate: { gte: startOfToday, lt: weekAhead } });
  return { AND: and };
}

/** Build a link to the item list with the given filters. */
export function itemsHref(f: Partial<ItemFilters>): string {
  const q = new URLSearchParams();
  if (f.state && f.state !== "open") q.set("state", f.state);
  if (f.type) q.set("type", f.type);
  if (f.priority) q.set("priority", f.priority);
  if (f.project) q.set("project", f.project);
  if (f.due) q.set("due", f.due);
  const s = q.toString();
  return s ? `/?${s}` : "/";
}
