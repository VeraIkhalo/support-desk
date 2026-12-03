import { handler, json, readJson } from "@/lib/http";
import { loginSchema } from "@/lib/validators/auth";
import { authenticate } from "@/lib/services/auth.service";
import { setSessionCookie } from "@/lib/auth/session";

export const POST = handler(async (req: Request) => {
  const input = loginSchema.parse(await readJson(req));
  const user = await authenticate(input);
  await setSessionCookie({ sub: user.id, role: user.role, name: user.name, email: user.email });
  return json({ user });
});
