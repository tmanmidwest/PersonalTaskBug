import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { ItemRow } from "@/components/item-row";
import { ItemType } from "@prisma/client";
import { PRIORITY_META, TYPE_META } from "@/lib/ui";
import {
  ItemFilters,
  itemFiltersWhere,
  itemsHref,
  parseItemFilters,
} from "@/lib/item-filters";

export const dynamic = "force-dynamic";

const LIMIT = 200;

const TYPE_TABS = [
  { key: undefined, label: "All" },
  { key: "TASK", label: "Tasks" },
  { key: "BUG", label: "Bugs" },
  { key: "FEATURE", label: "Features" },
] as const;

const STATE_TABS = [
  { key: "open", label: "Open" },
  { key: "done", label: "Done" },
  { key: "all", label: "All" },
] as const;

const DUE_LABEL = { overdue: "Overdue", week: "Due this week" } as const;

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const filters = parseItemFilters(await searchParams);

  const [items, total, project] = await Promise.all([
    prisma.item.findMany({
      where: itemFiltersWhere(user.id, filters),
      orderBy:
        filters.due || filters.state !== "open"
          ? [{ dueDate: "asc" }, { priority: "desc" }, { updatedAt: "desc" }]
          : [{ priority: "desc" }, { createdAt: "desc" }],
      take: LIMIT,
      include: {
        project: { select: { key: true, name: true } },
        status: { select: { name: true, color: true } },
        labels: { select: { id: true, name: true, color: true } },
      },
    }),
    prisma.item.count({ where: itemFiltersWhere(user.id, filters) }),
    filters.project
      ? prisma.project.findFirst({
          where: { ownerId: user.id, key: filters.project },
          select: { name: true, color: true },
        })
      : null,
  ]);

  const with_ = (patch: Partial<ItemFilters>) => itemsHref({ ...filters, ...patch });

  const chips: { label: string; color?: string; clear: string }[] = [];
  if (filters.project)
    chips.push({
      label: project?.name ?? filters.project,
      color: project?.color,
      clear: with_({ project: undefined }),
    });
  if (filters.priority)
    chips.push({
      label: `${PRIORITY_META[filters.priority].label} priority`,
      color: PRIORITY_META[filters.priority].color,
      clear: with_({ priority: undefined }),
    });
  if (filters.due)
    chips.push({ label: DUE_LABEL[filters.due], clear: with_({ due: undefined }) });

  const stateWord =
    filters.state === "open" ? "open" : filters.state === "done" ? "completed" : "";
  const typeWord = filters.type ? `${TYPE_META[filters.type].label.toLowerCase()}s` : "items";
  const title = filters.due
    ? `${DUE_LABEL[filters.due]}`
    : `${stateWord ? `${stateWord[0].toUpperCase()}${stateWord.slice(1)} ` : "All "}${typeWord}`;

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <div className="mb-5">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-sm text-slate-500">
          {total} {total === 1 ? "item" : "items"}
          {project ? ` in ${project.name}` : " across your projects"}
          {total > LIMIT && ` · showing the first ${LIMIT}`}
        </p>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {TYPE_TABS.map((f) => {
          const active = f.key === filters.type;
          return (
            <Link
              key={f.label}
              href={with_({ type: f.key })}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
                active
                  ? "bg-brand-500 text-white"
                  : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              {f.key && TYPE_META[f.key as ItemType].icon} {f.label}
            </Link>
          );
        })}
        <div className="ml-auto flex rounded-lg bg-slate-100 p-0.5 text-sm">
          {STATE_TABS.map((s) => (
            <Link
              key={s.key}
              href={with_({ state: s.key })}
              className={`rounded-md px-3 py-1 ${
                filters.state === s.key ? "bg-white shadow-sm" : "text-slate-500"
              }`}
            >
              {s.label}
            </Link>
          ))}
        </div>
      </div>

      {chips.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {chips.map((c) => (
            <Link
              key={c.label}
              href={c.clear}
              title="Remove filter"
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
            >
              {c.color && (
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: c.color }}
                />
              )}
              {c.label}
              <span className="text-slate-400">✕</span>
            </Link>
          ))}
          <Link href={itemsHref({ state: filters.state })} className="text-xs text-brand-700 hover:underline">
            Clear filters
          </Link>
        </div>
      )}
      {chips.length === 0 && <div className="mb-2" />}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <div className="mb-2 text-3xl">🎉</div>
          <p className="font-medium">Nothing here.</p>
          <p className="text-sm text-slate-500">
            Use the ＋ button to capture a task, bug, or idea.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <ItemRow key={item.id} item={item} showProject={!filters.project} />
          ))}
        </div>
      )}
    </div>
  );
}
