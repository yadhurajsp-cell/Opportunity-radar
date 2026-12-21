"use server";
// Admin-only actions. Every one re-checks the role on the server from the session:
// a form posted by hand reaches the same guard as a click in the page.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { DuplicateReviewError, mergeDuplicate, rejectDuplicate, undoMerge } from "@radar/catalog";

const Id = z.coerce.number().int().positive();

export type AdminResult = { ok: true; message: string } | { ok: false; message: string };

function refresh() {
  revalidatePath("/admin/duplicates");
  revalidatePath("/admin");
  revalidatePath("/", "layout"); // the merged event disappears from every list
}

export async function mergeDuplicateAction(_prev: AdminResult | null, form: FormData): Promise<AdminResult> {
  const admin = await requireAdmin();
  const pairId = Id.safeParse(form.get("pairId"));
  const keepId = Id.safeParse(form.get("keepId"));
  if (!pairId.success || !keepId.success) return { ok: false, message: "That request was not understood." };
  let moved = 0;
  try {
    ({ movedSaves: moved } = await mergeDuplicate(db, { pairId: pairId.data, keepId: keepId.data, reviewerId: admin.id }));
  } catch (e) {
    if (e instanceof DuplicateReviewError) return { ok: false, message: e.message };
    throw e;
  }
  refresh();
  // The pair leaves the review list, taking this form with it, so the outcome is shown by the page.
  redirect(`/admin/duplicates?done=merged&moved=${moved}`);
}

export async function rejectDuplicateAction(_prev: AdminResult | null, form: FormData): Promise<AdminResult> {
  const admin = await requireAdmin();
  const pairId = Id.safeParse(form.get("pairId"));
  if (!pairId.success) return { ok: false, message: "That request was not understood." };
  try {
    await rejectDuplicate(db, { pairId: pairId.data, reviewerId: admin.id });
  } catch (e) {
    if (e instanceof DuplicateReviewError) return { ok: false, message: e.message };
    throw e;
  }
  refresh();
  redirect("/admin/duplicates?done=rejected");
}

export async function undoMergeAction(_prev: AdminResult | null, form: FormData): Promise<AdminResult> {
  const admin = await requireAdmin();
  const pairId = Id.safeParse(form.get("pairId"));
  if (!pairId.success) return { ok: false, message: "That request was not understood." };
  try {
    await undoMerge(db, { pairId: pairId.data, reviewerId: admin.id });
  } catch (e) {
    if (e instanceof DuplicateReviewError) return { ok: false, message: e.message };
    throw e;
  }
  refresh();
  redirect("/admin/duplicates?done=undone");
}
