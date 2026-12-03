import { handler, json, readJson } from "@/lib/http";
import { registerSchema } from "@/lib/validators/auth";
import { registerCustomer } from "@/lib/services/auth.service";
import { setSessionCookie } from "@/lib/auth/session";

export const POST = handler(async (req: Request) => {
  const input = registerSchema.parse(await readJson(req));
  const user = await registerCustomer(input);
  await setSessionCookie({ sub: user.id, role: user.role, name: user.name, email: user.email });
  return json({ user }, 201);
});
