import { handler, json, readJson } from "@/lib/http";
import { loginSchema } from "@/lib/validators/auth";
import { authenticate } from "@/lib/services/auth.service";
import { setSessionCookie } from "@/lib/auth/session";
import { RATE_LIMITS, clientIp, enforceRateLimit } from "@/lib/services/rate-limit.service";

export const POST = handler(async (req: Request) => {
  await enforceRateLimit(RATE_LIMITS.login, clientIp(req));
  const input = loginSchema.parse(await readJson(req));
  const user = await authenticate(input);
  await setSessionCookie({ sub: user.id, role: user.role, name: user.name, email: user.email });
  return json({ user });
});
