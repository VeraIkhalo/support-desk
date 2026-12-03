import mongoose from "mongoose";
import { connectDB } from "../lib/db";
import { backfillTicketTimings } from "../lib/maintenance/backfill";

try {
  process.loadEnvFile(".env.local");
} catch {}

async function main() {
  await connectDB();
  const timings = await backfillTicketTimings();
  console.log(`✔ First response times set on ${timings.firstResponse} tickets, resolution times on ${timings.resolved}, SLA deadlines on ${timings.sla}`);
}

main()
  .catch((err) => {
    console.error("Backfill failed:", err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
