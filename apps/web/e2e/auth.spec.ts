import { expect, test } from "@playwright/test";

// Each run uses a fresh email so it can repeat against the same dev database.
const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
const password = "e2e-password-long-enough";

test.describe.configure({ mode: "serial" });

test("signed-out visitors are sent from /home to the log-in page", async ({ page }) => {
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("landing page explains the product and links to sign up", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("eligibility and location");
  await page.getByRole("link", { name: "Create your free account" }).first().click();
  await expect(page).toHaveURL(/\/sign-up$/);
});

test("sign up, reach home, log out, log back in", async ({ page }, info) => {
  const myEmail = info.project.name + "-" + email;
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Priya Tester");
  await page.getByLabel("Email").fill(myEmail);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  // New accounts start onboarding; it can be skipped.
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.goto("/home");
  await expect(page.getByRole("heading", { name: "Welcome back, Priya" })).toBeVisible();

  // On phones the sign-out button lives in the menu drawer.
  const menu = page.getByRole("button", { name: "Open menu" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);

  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in$/);

  await page.getByLabel("Email").fill(myEmail);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/home$/);
});

test("a wrong password shows one neutral message", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("nobody@example.test");
  await page.getByLabel("Password", { exact: true }).fill("wrong-password-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("That email and password don't match an account.")).toBeVisible();
});

test("forgot password always confirms, without revealing accounts", async ({ page }) => {
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill("nobody@example.test");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("If an account uses that email")).toBeVisible();
});
