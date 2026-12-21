"use server";
// Mark notifications read. The user comes from the session; only their own rows can change.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { markRead } from "@radar/catalog";

export async function markReadAction(form: FormData) {
  const user = await requireUser();
  const id = z.coerce.number().int().positive().safeParse(form.get("id"));
  await markRead(db, user.id, id.success ? id.data : undefined);
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
}
