import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { triageTicket } from "@/lib/services/ai.service";
import { createTicket, getTicket, updateTicket } from "@/lib/services/ticket.service";
import { addComment, listComments } from "@/lib/services/comment.service";

vi.mock("@/lib/services/ai.service", () => ({ triageTicket: vi.fn() }));

setupTestDb();

beforeEach(() => {
  vi.mocked(triageTicket).mockResolvedValue(null);
});

async function setup() {
  const customer = await createUser("customer");
  const agent = await createUser("agent");
  const ticket = await createTicket(customer.session, {
    title: "Export to CSV fails",
    description: "Clicking export gives a blank file every time.",
  });
  return { customer, agent, ticket };
}

describe("comments", () => {
  it("shows a back-and-forth conversation in order", async () => {
    const { customer, agent, ticket } = await setup();
    await addComment(agent.session, ticket.id, { body: "Which browser are you using?", internal: false });
    await addComment(customer.session, ticket.id, { body: "Firefox on Mac.", internal: false });

    const comments = await listComments(customer.session, ticket.id);
    expect(comments.map((c) => c.body)).toEqual(["Which browser are you using?", "Firefox on Mac."]);
    expect(comments[0].author).toMatchObject({ name: agent.session.name, role: "agent" });
  });

  it("hides internal notes from customers but shows them to agents", async () => {
    const { customer, agent, ticket } = await setup();
    await addComment(agent.session, ticket.id, { body: "Public reply", internal: false });
    await addComment(agent.session, ticket.id, { body: "Looks like a known bug", internal: true });

    expect((await listComments(customer.session, ticket.id)).map((c) => c.body)).toEqual(["Public reply"]);
    expect(await listComments(agent.session, ticket.id)).toHaveLength(2);
  });

  it("never lets customers post internal notes", async () => {
    const { customer, agent, ticket } = await setup();
    const comment = await addComment(customer.session, ticket.id, { body: "Sneaky", internal: true });

    expect(comment.internal).toBe(false);
    expect((await listComments(agent.session, ticket.id))[0].internal).toBe(false);
  });

  it("blocks other customers from reading or posting", async () => {
    const { ticket } = await setup();
    const stranger = await createUser("customer");

    await expect(listComments(stranger.session, ticket.id)).rejects.toMatchObject({ status: 404 });
    await expect(addComment(stranger.session, ticket.id, { body: "Hi", internal: false })).rejects.toMatchObject({
      status: 404,
    });
  });

  it("reopens a resolved ticket when the customer replies", async () => {
    const { customer, agent, ticket } = await setup();
    await updateTicket(agent.session, ticket.id, { status: "resolved" });

    await addComment(customer.session, ticket.id, { body: "Still broken for me.", internal: false });
    expect((await getTicket(customer.session, ticket.id)).status).toBe("open");
  });

  it("does not reopen a resolved ticket when an agent adds a note", async () => {
    const { agent, ticket } = await setup();
    await updateTicket(agent.session, ticket.id, { status: "resolved" });

    await addComment(agent.session, ticket.id, { body: "Closing note", internal: true });
    expect((await getTicket(agent.session, ticket.id)).status).toBe("resolved");
  });
});

describe("admin notes", () => {
  it("lets admins write internal notes that customers cannot see", async () => {
    const { customer, ticket } = await setup();
    const admin = await createUser("admin");
    await addComment(admin.session, ticket.id, { body: "Escalating to engineering", internal: true });

    expect(await listComments(customer.session, ticket.id)).toHaveLength(0);
    expect((await listComments(admin.session, ticket.id))[0]).toMatchObject({ internal: true });
  });
});
