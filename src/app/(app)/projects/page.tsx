import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const user = await requireUser();
  const all = await prisma.project.findMany({
    where: { ownerId: user.id },
    orderBy: { createdAt: "asc" },
    include: {
      _count: { select: { items: true } },
    },
  });
  const projects = all.filter((p) => !p.archived);
  const archived = all.filter((p) => p.archived);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <div className="mb-5 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Projects</h1>
        <Link
          href="/projects/new"
          className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600"
        >
          ＋ New
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {projects.map((p) => (
          <div
            key={p.id}
            className="relative rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-brand-300 hover:shadow-sm"
          >
            <Link
              href={`/projects/${p.key}/settings`}
              aria-label={`${p.name} settings`}
              title="Edit, archive, or delete"
              className="absolute right-3 top-3 z-10 rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              ⚙︎
            </Link>
            <Link href={`/projects/${p.key}`} className="block">
            <div className="flex items-center gap-3 pr-8">
              <span
                className="flex h-10 w-10 items-center justify-center rounded-xl font-bold text-white"
                style={{ backgroundColor: p.color }}
              >
                {p.key.slice(0, 2)}
              </span>
              <div>
                <div className="font-semibold">{p.name}</div>
                <div className="text-xs text-slate-500">
                  {p._count.items} item{p._count.items === 1 ? "" : "s"}
                </div>
              </div>
            </div>
            {p.description && (
              <p className="mt-3 line-clamp-2 text-sm text-slate-500">
                {p.description}
              </p>
            )}
            </Link>
          </div>
        ))}
      </div>

      {projects.length === 0 && (
        <p className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
          No active projects. Create one to start tracking bugs and features.
        </p>
      )}

      {archived.length > 0 && (
        <details className="mt-8 group">
          <summary className="cursor-pointer list-none text-sm font-semibold text-slate-500 hover:text-slate-800">
            <span className="inline-block transition group-open:rotate-90">▸</span>{" "}
            Archived ({archived.length})
          </summary>
          <ul className="mt-3 space-y-2">
            {archived.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/projects/${p.key}/settings`}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 opacity-75 transition hover:opacity-100"
                >
                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold text-white grayscale"
                    style={{ backgroundColor: p.color }}
                  >
                    {p.key.slice(0, 2)}
                  </span>
                  <span className="flex-1 text-sm font-medium">{p.name}</span>
                  <span className="text-xs text-slate-500">
                    {p._count.items} item{p._count.items === 1 ? "" : "s"} · Restore or delete →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
