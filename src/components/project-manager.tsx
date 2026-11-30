"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  deleteProject,
  setProjectArchived,
  updateProject,
} from "@/server/actions/projects";

type Project = {
  id: string;
  name: string;
  key: string;
  color: string;
  description: string | null;
  archived: boolean;
};

const SWATCHES = [
  "#6366f1",
  "#8b5cf6",
  "#ec4899",
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#06b6d4",
  "#3b82f6",
  "#64748b",
];

const inputClass =
  "mt-1 w-full rounded-xl border border-slate-200 px-4 py-2.5 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";

function errorMessage(e: unknown) {
  return e instanceof Error ? e.message : "Something went wrong.";
}

/** Edit a project's name, color, and description. */
export function ProjectDetailsForm({ project }: { project: Project }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [color, setColor] = useState(project.color);
  const [name, setName] = useState(project.name);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function save(fd: FormData) {
    setError(null);
    setSaved(false);
    startTransition(async () => {
      try {
        await updateProject(project.id, fd);
        setSaved(true);
        router.refresh();
      } catch (e) {
        setError(errorMessage(e));
      }
    });
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="mb-1 font-semibold">Details</h2>
      <p className="mb-4 text-xs text-slate-500">
        Rename the project or change its color. The key{" "}
        <span className="font-mono">{project.key}</span> stays the same so item
        references like <span className="font-mono">{project.key}-12</span> keep
        working.
      </p>

      <form action={save} className="space-y-4">
        <div className="flex items-center gap-3">
          <span
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white transition-colors"
            style={{ backgroundColor: color }}
          >
            {project.key.slice(0, 2)}
          </span>
          <label className="block flex-1 text-sm font-medium text-slate-700">
            Name
            <input
              name="name"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
          </label>
        </div>

        <div>
          <div className="text-sm font-medium text-slate-700">Color</div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={`Use color ${c}`}
                aria-pressed={color.toLowerCase() === c}
                className={`h-9 w-9 rounded-full transition ${
                  color.toLowerCase() === c
                    ? "ring-2 ring-slate-800 ring-offset-2"
                    : "hover:scale-110"
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
            <label
              className="relative flex h-9 items-center gap-1 rounded-full border border-slate-200 px-3 text-xs text-slate-500 hover:bg-slate-50"
              title="Pick any color"
            >
              Custom
              <input
                type="color"
                name="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
              />
            </label>
          </div>
        </div>

        <label className="block text-sm font-medium text-slate-700">
          Description
          <textarea
            name="description"
            rows={3}
            maxLength={2000}
            defaultValue={project.description ?? ""}
            placeholder="What is this project about?"
            className={`${inputClass} resize-none text-sm`}
          />
        </label>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
          >
            {pending ? "Saving…" : "Save changes"}
          </button>
          {saved && !pending && (
            <span className="text-sm text-green-600">Saved ✓</span>
          )}
        </div>
      </form>
    </div>
  );
}

/** Archive / restore, and permanent delete behind a typed confirmation. */
export function ProjectDangerZone({
  project,
  itemCount,
}: {
  project: Project;
  itemCount: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");

  function run(fn: () => Promise<void>, after?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        await fn();
        if (after) after();
        else router.refresh();
      } catch (e) {
        setError(errorMessage(e));
      }
    });
  }

  const keyMatches = typed.trim().toUpperCase() === project.key;

  return (
    <div className="rounded-2xl border border-red-200 bg-white p-5">
      <h2 className="mb-4 font-semibold text-red-700">Archive or delete</h2>

      <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-sm font-medium">
            {project.archived ? "Restore this project" : "Archive this project"}
          </div>
          <p className="text-xs text-slate-500">
            {project.archived
              ? "Bring it back to your sidebar, boards, and dashboard."
              : "Hides it and its items from your sidebar, open items, and dashboard. Nothing is deleted, and you can restore it any time."}
          </p>
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(() => setProjectArchived(project.id, !project.archived))
          }
          className="shrink-0 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {project.archived ? "↩︎ Restore" : "🗄 Archive"}
        </button>
      </div>

      <div className="pt-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-sm font-medium">Delete this project</div>
            <p className="text-xs text-slate-500">
              Permanently removes the project
              {itemCount > 0 && (
                <>
                  {" "}
                  and its{" "}
                  <strong className="text-red-600">
                    {itemCount} item{itemCount === 1 ? "" : "s"}
                  </strong>{" "}
                  with their comments, history, and attachments
                </>
              )}
              . This can&apos;t be undone.
            </p>
          </div>
          {!confirming && (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="shrink-0 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50"
            >
              🗑 Delete…
            </button>
          )}
        </div>

        {confirming && (
          <form
            action={() => run(
                () => deleteProject(project.id, typed),
                () => {
                  router.push("/projects");
                  router.refresh();
                },
              )}
            className="mt-4 rounded-xl bg-red-50 p-4"
          >
            {itemCount > 0 && !project.archived && (
              <p className="mb-3 text-sm text-red-700">
                Just want it out of the way? <strong>Archive</strong> keeps
                everything and hides it.
              </p>
            )}
            <label className="block text-sm font-medium text-red-800">
              Type <span className="font-mono">{project.key}</span> to confirm
              <input
                autoFocus
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="mt-1 w-full rounded-xl border border-red-200 bg-white px-4 py-2.5 font-mono uppercase focus:border-red-400 focus:outline-none focus:ring-2 focus:ring-red-100"
              />
            </label>
            <div className="mt-3 flex gap-2">
              <button
                type="submit"
                disabled={!keyMatches || pending}
                className="flex-1 rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40"
              >
                {pending ? "Deleting…" : "Delete forever"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirming(false);
                  setTyped("");
                }}
                className="rounded-xl px-4 py-2.5 text-sm text-slate-600 hover:bg-white"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}
