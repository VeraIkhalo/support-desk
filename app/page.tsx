import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { homePathFor } from "@/lib/constants";

export default async function Home() {
  const session = await getSession();
  redirect(session ? homePathFor(session.role) : "/login");
}
