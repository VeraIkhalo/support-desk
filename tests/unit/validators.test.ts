import { describe, expect, it } from "vitest";
import { loginSchema, registerSchema } from "@/lib/validators/auth";
import { createTicketSchema, listTicketsQuerySchema, updateTicketSchema } from "@/lib/validators/ticket";

describe("auth validators", () => {
  it("normalises email to lowercase and trims it", () => {
    const parsed = loginSchema.parse({ email: "  Customer@Demo.COM ", password: "x" });
    expect(parsed.email).toBe("customer@demo.com");
  });

  it("rejects short passwords on registration", () => {
    const result = registerSchema.safeParse({ name: "Vera", email: "v@x.com", password: "short" });
    expect(result.success).toBe(false);
  });

  it("rejects invalid emails", () => {
    expect(loginSchema.safeParse({ email: "not-an-email", password: "x" }).success).toBe(false);
  });
});

describe("ticket validators", () => {
  it("requires a meaningful title and description", () => {
    expect(createTicketSchema.safeParse({ title: "Hi", description: "short" }).success).toBe(false);
    expect(
      createTicketSchema.safeParse({ title: "Cannot log in", description: "The login button does nothing." }).success,
    ).toBe(true);
  });

  it("only accepts known statuses", () => {
    expect(updateTicketSchema.safeParse({ status: "resolved" }).success).toBe(true);
    expect(updateTicketSchema.safeParse({ status: "closed" }).success).toBe(false);
  });

  it("coerces and defaults list query params", () => {
    expect(listTicketsQuerySchema.parse({ page: "3" })).toEqual({ page: 3, pageSize: 20 });
    expect(listTicketsQuerySchema.safeParse({ pageSize: "500" }).success).toBe(false);
  });
});

describe("comment validator", () => {
  it("rejects empty or whitespace-only messages", async () => {
    const { createCommentSchema } = await import("@/lib/validators/comment");
    expect(createCommentSchema.safeParse({ body: "   " }).success).toBe(false);
    expect(createCommentSchema.parse({ body: " Hello " })).toEqual({ body: "Hello", internal: false });
  });
});
