import type { NextRequest } from "next/server";
import { handler, json, readJson } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { createCommentSchema } from "@/lib/validators/comment";
import { addComment, listComments } from "@/lib/services/comment.service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req: NextRequest, ctx: Ctx) => {
  const session = await requireSession();
  const { id } = await ctx.params;
  return json({ comments: await listComments(session, id) });
});

export const POST = handler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requireSession();
  const { id } = await ctx.params;
  const input = createCommentSchema.parse(await readJson(req));
  return json({ comment: await addComment(session, id, input) }, 201);
});
