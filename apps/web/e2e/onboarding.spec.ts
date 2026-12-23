import { expect, test, type Page } from "@playwright/test";

const password = "e2e-password-long-enough";

async function signUp(page: Page, tag: string) {
  const email = `onb-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Karthik Test");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

test("signed-out visitors can't open onboarding or settings", async ({ page }) => {
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("complete all five onboarding steps, then see the choices in Home and Settings", async ({ page }, info) => {
  await signUp(page, info.project.name);

  // Step 1: about you
  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
  await page.getByLabel("Education level").selectOption("undergraduate");
  await page.getByLabel("Graduation year").fill("2027");
  await page.getByLabel("College or organisation").fill("NIT Trichy");
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 2: topics
  await expect(page.getByRole("heading", { name: "Your topics" })).toBeVisible();
  await page.getByText("AI Agents", { exact: true }).click();
  await page.getByText("Retrieval-Augmented Generation", { exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 3: kinds of events
  await expect(page.getByRole("heading", { name: "Kinds of events" })).toBeVisible();
  await page.getByText("Hackathons", { exact: true }).click();
  await page.getByText("Online", { exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 4: locations
  await expect(page.getByRole("heading", { name: "Where you are" })).toBeVisible();
  await page.getByLabel("City").fill("Tiruchira");
  await page.getByRole("option", { name: /Tiruchirappalli/ }).click();
  await page.getByRole("button", { name: "Add city" }).click();
  await expect(page.getByRole("list", { name: "Your locations" })).toContainText("Tiruchirappalli");
  await page.getByRole("link", { name: "Continue" }).click();

  // Step 5: notifications
  await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
  await page.getByLabel("Digest time").selectOption("9");
  await page.getByRole("button", { name: "Finish setup" }).click();

  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByText("Finish setting up your radar")).toHaveCount(0);
  await expect(page.getByText("AI Agents").first()).toBeVisible();
  await expect(page.getByText("Tiruchirappalli · 250 km")).toBeVisible();
  await expect(page.getByText("Tiruchirappalli (250 km) + Online")).toBeVisible();

  // Settings shows the saved values and can change them.
  await page.goto("/settings");
  await expect(page.getByLabel("College or organisation")).toHaveValue("NIT Trichy");
  await page.getByLabel("Radius for Tiruchirappalli in km").fill("100");
  await page.getByRole("button", { name: "Update" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Radius for Tiruchirappalli in km")).toHaveValue("100");

  await page.getByRole("button", { name: "Remove Tiruchirappalli" }).click();
  await expect(page.getByText("No locations yet.")).toBeVisible();
});

test("skipping every step still finishes onboarding", async ({ page }, info) => {
  await signUp(page, `skip-${info.project.name}`);
  for (let i = 0; i < 3; i++) await page.getByRole("link", { name: "Skip for now" }).click();
  await page.getByRole("link", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Skip and finish with default settings" }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByText("None yet, so only online events will match.")).toBeVisible();
});

test("a city has to be picked from the suggestions", async ({ page }, info) => {
  await signUp(page, `pick-${info.project.name}`);
  await page.goto("/settings#locations");
  await page.getByLabel("City").fill("Somewhere I made up");
  await expect(page.getByText("No city by that name.")).toBeVisible();
  await page.getByRole("button", { name: "Add city" }).click();
  await expect(page.getByText("Choose a city from the suggestions.")).toBeVisible();
  await expect(page.getByText("No locations yet.")).toBeVisible();
});

test("an out-of-range radius is refused with a clear message", async ({ page }, info) => {
  await signUp(page, `radius-${info.project.name}`);
  await page.goto("/settings#locations");
  await page.getByLabel("City").fill("Chennai");
  await expect(page.getByRole("option", { name: /^Chennai/ })).toBeVisible();
  await page.getByLabel("City").press("Enter"); // picks the highlighted suggestion
  // Bypass the browser's own min/max check to prove the server checks too.
  await page.getByLabel("Radius (km)").evaluate((el) => el.removeAttribute("max"));
  await page.getByLabel("Radius (km)").fill("9000");
  await page.getByRole("button", { name: "Add city" }).click();
  await expect(page.getByText("Radius can be at most 5000 km.")).toBeVisible();
});

test("the map page explains itself and lists what it shows", async ({ page }, info) => {
  await signUp(page, `map-${info.project.name}`);
  await page.goto("/map");
  await expect(page.getByRole("heading", { name: "In-person matches near you" })).toBeVisible();
  await expect(page.getByRole("region", { name: /Map of your saved places/ })).toBeVisible();
  await expect(page.getByText("Save a place to see in-person events around it.")).toBeVisible();
  await expect(page.getByRole("link", { name: "OpenStreetMap" }).first()).toBeVisible();
});

test("explore filters update the address, and a missing opportunity shows a clear page", async ({ page }, info) => {
  await signUp(page, `explore-${info.project.name}`);
  await page.goto("/explore");
  await expect(page.getByRole("search", { name: "Search and filter opportunities" })).toBeVisible();
  if (info.project.name.includes("mobile")) await page.getByRole("button", { name: /Filters/ }).click();
  await page.getByRole("radio", { name: "Anywhere" }).check();
  await expect(page).toHaveURL(/\/explore\?where=anywhere$/);
  await expect(page.getByRole("link", { name: /Anywhere/ })).toBeVisible(); // active-filter chip
  await page.goto("/explore?sort=nonsense&page=-4&cat=parties");
  await expect(page.getByRole("combobox", { name: "Sort" })).toHaveValue("match"); // bad values ignored
  await page.goto("/events/999999999");
  await expect(page.getByRole("heading", { name: "We can't find that opportunity" })).toBeVisible();
});

test("save an opportunity, change its status, add a note, then stop tracking", async ({ page }, info) => {
  await signUp(page, `track-${info.project.name}`);
  await page.goto("/explore?where=anywhere");
  const save = page.getByRole("button", { name: /^Save / }).first();
  test.skip((await save.count()) === 0, "No opportunities in this database yet (run pnpm discover).");
  const title = (await save.getAttribute("aria-label"))!.replace(/^Save /, "");
  await save.click();
  const status = page.getByRole("combobox", { name: `Status for ${title}` });
  await expect(status).toHaveValue("saved");

  await page.goto("/saved");
  await expect(page.getByRole("link", { name: "Saved (1)" })).toBeVisible();
  await page.getByRole("combobox", { name: `Status for ${title}` }).selectOption("registered");
  await expect(page.getByRole("link", { name: "Registered (1)" })).toBeVisible();

  await page.getByRole("link", { name: title }).first().click();
  await page.getByLabel("Your private note").fill("Team: me + Asha");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("Note saved.")).toBeVisible();

  await page.goto("/saved");
  await expect(page.locator("summary").getByText("Team: me + Asha", { exact: true })).toBeVisible();
  // Notes can also be edited right on the Saved page.
  await page.getByText(`Your note for ${title}`, { exact: false }).click();
  await page.getByLabel("Your private note").fill("Team: me + Asha + Ravi");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("Note saved.")).toBeVisible();
  await page.getByRole("button", { name: `Stop tracking ${title}` }).click();
  await expect(page.getByText("Nothing saved yet")).toBeVisible();
});

test("notifications and deadlines pages, and the calendar file", async ({ page, request }, info) => {
  expect((await request.get("/calendar.ics")).status()).toBe(401); // signed out
  await signUp(page, `notes-${info.project.name}`);
  await page.goto("/notifications");
  await expect(page.getByText("No notifications yet")).toBeVisible();
  await page.goto("/explore?where=anywhere&sort=deadline");
  const save = page.getByRole("button", { name: /^Save / }).first();
  if (await save.count()) {
    const title = (await save.getAttribute("aria-label"))!.replace(/^Save /, "");
    await save.click();
    await expect(page.getByRole("combobox", { name: `Status for ${title}` })).toBeVisible();
    await page.goto("/calendar");
    await expect(page.getByRole("heading", { name: "Coming up" })).toBeVisible();
    await expect(page.getByRole("link", { name: title }).first()).toBeVisible();
  }
  const ics = await page.request.get("/calendar.ics");
  expect(ics.status()).toBe(200);
  expect(ics.headers()["content-type"]).toContain("text/calendar");
  expect(await ics.text()).toMatch(/^BEGIN:VCALENDAR/);
});


test("the sources page is honest about what is collected and what is not", async ({ page }, info) => {
  await signUp(page, `sources-${info.project.name}`);
  await page.goto("/sources");
  await expect(page.getByRole("heading", { name: "Where these opportunities come from" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Collected \(\d+\)$/ })).toBeVisible();
  // Sources we decided against are shown with their reason, not hidden.
  await expect(page.getByRole("heading", { name: /^Assessed and left alone \(\d+\)$/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Devpost" })).toBeVisible();
  await expect(page.getByText(/Terms of Service section 4 forbid automated access/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Hack2Skill" })).toBeVisible();
});

test("the Google button appears only when the server has credentials for it", async ({ page }) => {
  // This run has no GOOGLE_CLIENT_ID, so there must be no button leading nowhere.
  await page.goto("/sign-in");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();

  await page.goto("/sign-up");
  await expect(page.getByRole("button", { name: "Sign up with Google" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create account" })).toBeVisible();
});
