import { expect, test, type Page } from "@playwright/test";

let clientCounter = 0;

test.beforeEach(async ({ page }) => {
  clientCounter += 1;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.20.${process.pid % 250}.${clientCounter}` });
});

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

test("customer opens a ticket, agent replies and resolves it, customer reopens it", async ({ page }) => {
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

  await page.getByLabel("Reply").fill("Thanks, we are looking into it now.");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText("Thanks, we are looking into it now.")).toBeVisible();

  await page.getByLabel("Internal note (hidden from customer)").check();
  await page.getByLabel("Internal note", { exact: true }).fill("Payment provider logs show a timeout.");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByText("Payment provider logs show a timeout.")).toBeVisible();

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

  await page.getByRole("link", { name: new RegExp(title) }).click();
  await expect(page.getByText("Thanks, we are looking into it now.")).toBeVisible();
  await expect(page.getByText("Payment provider logs show a timeout.")).toHaveCount(0);

  await page.getByLabel("Reply").fill("It is still happening for me.");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText("It is still happening for me.")).toBeVisible();
  await expect(page.getByRole("article").getByText("Open", { exact: true })).toBeVisible();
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

test("agent assigns a ticket to themselves and sees it in their queue and the activity log", async ({ page }) => {
  await logIn(page, "agent2@demo.com");
  await expect(page).toHaveURL(/\/agent$/);

  await page.getByRole("link", { name: "Charged twice for my subscription" }).click();
  await page.getByRole("button", { name: "Assign to me" }).click();
  await expect(page.getByLabel("Assign ticket")).toHaveValue(/[a-f0-9]{24}/);
  await expect(page.getByText("Jordan Agent picked up the ticket")).toBeVisible();

  await page.getByRole("link", { name: "← Back" }).click();
  await page.getByLabel("Filter by assignee").selectOption("me");
  await expect(page.getByRole("link", { name: "Charged twice for my subscription" })).toBeVisible();
  await expect(page.getByRole("link", { name: "App crashes when uploading a PDF" })).toHaveCount(0);
});

test("admin promotes a new user to agent", async ({ page }) => {
  const email = `newhire${Date.now()}@test.com`;
  await page.goto("/register");
  await page.getByLabel("Name").fill("New Hire");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/tickets$/);
  await logOut(page);

  await logIn(page, "admin@demo.com");
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("link", { name: "Users" }).click();
  await page.getByLabel("Search users").fill("newhire");
  await page.getByLabel(`Role for ${email}`).selectOption("agent");
  await expect(page.getByLabel(`Role for ${email}`)).toBeEnabled();
  await logOut(page);

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/agent$/);
});

test("agents cannot open the admin area", async ({ page }) => {
  await logIn(page, "agent@demo.com");
  await expect(page).toHaveURL(/\/agent$/);
  await expect(page.getByRole("link", { name: "Users" })).toHaveCount(0);
  await page.goto("/admin/users");
  await expect(page).toHaveURL(/\/agent$/);
});

test("customer is notified when an agent replies and the notification opens the ticket", async ({ page }) => {
  const reply = `We are on it ${Date.now()}`;
  await logIn(page, "agent@demo.com");
  await page.getByRole("link", { name: "Charged twice for my subscription" }).click();
  await page.getByPlaceholder("Write a message").fill(reply);
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText(reply)).toBeVisible();
  await logOut(page);

  await logIn(page, "customer@demo.com");
  const bell = page.getByRole("button", { name: /Notifications, \d+ unread/ });
  await expect(bell).toBeVisible();
  await bell.click();
  await page.getByRole("button", { name: /Alex Agent replied to your ticket "Charged twice for my subscription"/ }).first().click();
  await expect(page.getByRole("heading", { name: "Charged twice for my subscription" })).toBeVisible();
  await expect(page.getByText(reply)).toBeVisible();
});

test("agents can filter tickets by SLA breached", async ({ page }) => {
  await logIn(page, "agent@demo.com");
  await page.getByLabel("Filter by SLA").selectOption("breached");
  await expect(page.getByText(/matching filters/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Dark mode for the dashboard" }).first()).toBeVisible();
});

test("pages and API responses carry security headers", async ({ request }) => {
  const page = await request.get("/login");
  const headers = page.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-powered-by"]).toBeUndefined();

  const api = await request.get("/api/auth/me");
  expect(api.status()).toBe(401);
  expect(api.headers()["cache-control"]).toContain("no-store");
});

test("customer and assigned agent chat on a ticket in two browsers", async ({ browser }) => {
  const agentCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `10.30.${process.pid % 250}.1` } });
  const customerCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `10.30.${process.pid % 250}.2` } });
  const agentPage = await agentCtx.newPage();
  const customerPage = await customerCtx.newPage();

  await logIn(agentPage, "agent@demo.com");
  await agentPage.getByRole("link", { name: "App crashes when uploading a PDF" }).click();
  await logIn(customerPage, "customer@demo.com");
  await customerPage.getByRole("link", { name: "App crashes when uploading a PDF" }).click();

  const chatLog = (page: Page) => page.getByRole("log", { name: "Chat history" });
  await expect(chatLog(customerPage).getByText("Great, thank you!")).toBeVisible();

  const fromAgent = `The fix is live ${Date.now()}`;
  await agentPage.getByLabel("Chat message").fill(fromAgent);
  await agentPage.getByLabel("Chat message").press("Enter");
  await expect(chatLog(agentPage).getByText(fromAgent)).toBeVisible();
  await expect(chatLog(customerPage).getByText(fromAgent)).toBeVisible({ timeout: 10_000 });

  const fromCustomer = `Works now, thanks ${Date.now()}`;
  await customerPage.getByLabel("Chat message").fill(fromCustomer);
  await customerPage.getByRole("button", { name: "Send", exact: true }).click();
  await expect(chatLog(agentPage).getByText(fromCustomer)).toBeVisible({ timeout: 10_000 });

  await agentCtx.close();
  await customerCtx.close();
});

test("other agents cannot join a chat that isn't theirs", async ({ page }) => {
  await logIn(page, "agent2@demo.com");
  await page.getByRole("link", { name: "App crashes when uploading a PDF" }).click();
  await expect(page.getByText(/This chat is between the customer and Alex Agent/)).toBeVisible();
  await expect(page.getByLabel("Chat message")).toHaveCount(0);
});
