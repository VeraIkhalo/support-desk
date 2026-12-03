import { expect, test, type Page } from "@playwright/test";

async function logIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("demo1234");
  await page.getByRole("button", { name: "Log in" }).click();
}

async function logOut(page: Page) {
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login/);
}

test("customer opens a ticket and an agent resolves it", async ({ page }) => {
  const title = `Checkout button frozen ${Date.now()}`;

  await logIn(page, "customer@demo.com");
  await expect(page).toHaveURL(/\/tickets$/);
  await expect(page.getByRole("heading", { name: "My tickets" })).toBeVisible();

  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Description").fill("The checkout button spins forever and the order never goes through.");
  await page.getByRole("button", { name: "Submit ticket" }).click();

  const card = page.getByRole("link", { name: new RegExp(title) });
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(card.getByText("Open", { exact: true })).toBeVisible();

  await logOut(page);
  await logIn(page, "agent@demo.com");
  await expect(page).toHaveURL(/\/agent$/);

  await page.getByRole("link", { name: title }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  await page.getByLabel("Change status").selectOption("resolved");
  await expect(page.getByLabel("Change status")).toBeEnabled();
  await page.reload();
  await expect(page.getByLabel("Change status")).toHaveValue("resolved");

  await page.getByRole("link", { name: "← Back" }).click();
  await page.getByLabel("Filter by status").selectOption("resolved");
  await expect(page.getByRole("link", { name: title })).toBeVisible();

  await logOut(page);
  await logIn(page, "customer@demo.com");
  await expect(page.getByRole("link", { name: new RegExp(title) }).getByText("Resolved")).toBeVisible();
});

test("customers cannot reach the agent dashboard", async ({ page }) => {
  await logIn(page, "customer@demo.com");
  await expect(page).toHaveURL(/\/tickets$/);
  await page.goto("/agent");
  await expect(page).toHaveURL(/\/tickets$/);
});

test("signed-out visitors are sent to login", async ({ page }) => {
  await page.goto("/agent");
  await expect(page).toHaveURL(/\/login\?next=%2Fagent/);
});

test("wrong password shows an error", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("customer@demo.com");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Invalid email or password" })).toBeVisible();
});
