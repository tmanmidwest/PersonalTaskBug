"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { revokeConnectedApp } from "@/server/actions/oauth";
import { relativeTime } from "@/lib/ui";

type Grant = {
  id: string;
  clientName: string;
  scopes: string[];
  createdAt: Date;
  lastUsedAt: Date | null;
};

/** Apps connected through OAuth (e.g. the Claude app's connector). */
export function ConnectedApps({ grants }: { grants: Grant[] }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="mb-1 font-semibold">Connected apps</h2>
      <p className="mb-4 text-xs text-slate-500">
        Apps you approved by signing in, such as Claude&apos;s connector.
        Disconnecting one cuts off its access immediately.
      </p>
      <ul className="space-y-2">
        {grants.length === 0 && (
          <li className="text-sm text-slate-400">No connected apps.</li>
        )}
        {grants.map((g) => (
          <li
            key={g.id}
            className="flex items-center gap-3 rounded-lg border border-slate-100 px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">
                {g.clientName}{" "}
                <span className="text-xs font-normal text-slate-400">
                  · {g.scopes.includes("write") ? "read & write" : "read only"}
                </span>
              </div>
              <div className="text-xs text-slate-400">
                connected {relativeTime(g.createdAt)}
                {g.lastUsedAt ? ` · last active ${relativeTime(g.lastUsedAt)}` : ""}
              </div>
            </div>
            <button
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  await revokeConnectedApp(g.id);
                  router.refresh();
                })
              }
              className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-red-50 hover:text-red-600"
            >
              Disconnect
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
