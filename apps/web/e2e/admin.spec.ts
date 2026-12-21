import { expect, test, type Page } from "@playwright/test";
import { eq, sql } from "drizzle-orm";
import { createDb, schema as s } from "@radar/db";

// These tests talk to the same database the app under test uses, so they can promote a user to
// admin (which the app itself deliberately offers no way to do) and plant a duplicate to review.
const conn = createDb(process.env.DATABASE_URL!, { max: 2 });
const db = conn.db;
const password = "e2e-password-long-enough";

test.afterAll(async () => {
  await conn.client.end();
});

async function signUp(page: Page, tag: string) {
  const email = `adm-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Admin Test");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  return email;
}

async function promote(email: string) {
  await db.update(s.user).set({ role: "admin" }).where(eq(s.user.email, email));
}

test("the admin area is closed to signed-out visitors and to ordinary users", async ({ page }, info) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/sign-in$/);

  await signUp(page, `plain-${info.project.name}`);
  // A signed-in non-admin gets "not found": the admin area does not announce that it exists.
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Needs attention" })).toHaveCount(0);

  await page.goto("/admin/duplicates");
  await expect(page.getByRole("heading", { name: "Duplicate review" })).toHaveCount(0);

  // The nav never offers it either.
  await page.goto("/home");
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
});

test("an admin reviews a duplicate, merges it, and the listing disappears everywhere", async ({ page }, info) => {
  const email = await signUp(page, `admin-${info.project.name}`);
  await promote(email);

  // Two listings of one hackathon, as discovery would have flagged them.
  const tag = `${info.project.name}-${Date.now()}`;
  const rows = await db
    .insert(s.event)
    .values([
      { title: `Quantum AI Sprint ${tag}`, organizer: "IISc", city: "Bengaluru", verified: true },
      { title: `Quantum AI Sprint ${tag} (online)`, organizer: "IISc Bangalore", city: "Bengaluru" },
    ])
    .returning({ id: s.event.id });
  const [keep, dup] = [rows[0]!.id, rows[1]!.id];
  await db.insert(s.duplicateCandidate).values({ eventId: keep, otherEventId: dup, score: "0.930", reason: "same title; same city" });

  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Needs attention" })).toBeVisible();
  await page.getByRole("link", { name: "Review now" }).click();
  await expect(page).toHaveURL(/\/admin\/duplicates$/);

  const card = page.getByRole("region", { name: new RegExp(`Quantum AI Sprint ${tag}$`) });
  await expect(card.getByText("93% alike")).toBeVisible();
  await expect(card.getByText("same title; same city")).toBeVisible();
  await card.getByRole("button", { name: "Keep the left one" }).click();
  await expect(page.getByText(/^Merged\. Nothing was deleted/)).toBeVisible();

  // The merged listing is hidden, and its page sends the reader to the one that was kept.
  const [hidden] = await db.select({ mergedIntoId: s.event.mergedIntoId }).from(s.event).where(eq(s.event.id, dup));
  expect(hidden!.mergedIntoId).toBe(keep);
  await page.goto(`/events/${dup}`);
  await expect(page).toHaveURL(new RegExp(`/events/${keep}$`));

  // And the decision is on the record, with who made it.
  await page.goto("/admin/duplicates?status=merged");
  const entry = page.getByRole("region", { name: new RegExp(`Decision on Quantum AI Sprint ${tag} and`) });
  await expect(entry.getByText(/decided \d{4}-\d{2}-\d{2} by /)).toBeVisible();

  // Undo brings it back for review.
  await entry.getByRole("button", { name: "Undo merge" }).click();
  await expect(page.getByText(/The listing is back/)).toBeVisible();
  const [restored] = await db.select({ mergedIntoId: s.event.mergedIntoId }).from(s.event).where(eq(s.event.id, dup));
  expect(restored!.mergedIntoId).toBeNull();

  // Tidy up so repeated runs start clean.
  await db.delete(s.duplicateCandidate).where(sql`${s.duplicateCandidate.eventId} in (${keep}, ${dup})`);
  await db.delete(s.event).where(sql`${s.event.id} in (${keep}, ${dup})`);
});
