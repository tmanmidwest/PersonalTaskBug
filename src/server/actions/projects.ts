"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import * as projects from "@/server/services/projects";

const projectInput = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  key: z
    .string()
    .trim()
    .min(1)
    .max(10)
    .regex(/^[A-Za-z0-9]+$/, "Key must be letters and numbers only"),
  description: z.string().trim().max(2000).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

export async function createProject(formData: FormData) {
  const user = await requireUser();
  const parsed = projectInput.parse({
    name: formData.get("name"),
    key: (formData.get("key") as string)?.toUpperCase(),
    description: formData.get("description") || undefined,
    color: formData.get("color") || undefined,
  });

  await projects.createProject(user.id, parsed);

  revalidatePath("/", "layout");
  redirect(`/projects/${parsed.key}`);
}

export async function updateProject(projectId: string, formData: FormData) {
  const user = await requireUser();
  const parsed = projectInput
    .pick({ name: true, description: true, color: true })
    .parse({
      name: formData.get("name"),
      description: (formData.get("description") as string | null) ?? "",
      color: formData.get("color") || undefined,
    });

  await projects.updateProject(user.id, projectId, {
    name: parsed.name,
    // An emptied description clears it.
    description: parsed.description ? parsed.description : null,
    color: parsed.color,
  });
  revalidatePath("/", "layout");
}

export async function setProjectArchived(projectId: string, archived: boolean) {
  const user = await requireUser();
  await projects.setProjectArchived(user.id, projectId, archived);
  revalidatePath("/", "layout");
}

export async function deleteProject(projectId: string, confirmKey: string) {
  const user = await requireUser();
  await projects.deleteProject(user.id, projectId, z.string().max(20).parse(confirmKey));
  revalidatePath("/", "layout");
}
