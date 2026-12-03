import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "../lib/db";
import { User } from "../lib/models/User";
import { Ticket } from "../lib/models/Ticket";
import { RateLimit } from "../lib/models/RateLimit";

try {
  process.loadEnvFile(".env.local");
} catch {}

const DEMO_PASSWORD = "demo1234";

async function upsertUser(name: string, email: string, role: "customer" | "agent") {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  return User.findOneAndUpdate(
    { email },
    { name, email, role, passwordHash },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  );
}

async function main() {
  await connectDB();
  await Promise.all([User.syncIndexes(), Ticket.syncIndexes(), RateLimit.syncIndexes()]);

  const customer = await upsertUser("Casey Customer", "customer@demo.com", "customer");
  const agent = await upsertUser("Alex Agent", "agent@demo.com", "agent");

  await Ticket.deleteMany({ createdBy: customer._id });
  await RateLimit.deleteMany({});

  const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);
  const samples = [
    {
      title: "Charged twice for my subscription",
      description: "My card statement shows two charges of $29 on the same day for the Pro plan. Please refund the duplicate.",
      status: "open", priority: "high", category: "billing",
      aiSummary: "Customer was double-charged for the Pro subscription and requests a refund.",
      createdAt: hoursAgo(2),
    },
    {
      title: "App crashes when uploading a PDF",
      description: "Every time I upload a PDF larger than ~5MB the page freezes and then shows 'Something went wrong'. Smaller files work.",
      status: "in_progress", priority: "medium", category: "technical", assignedTo: agent._id,
      aiSummary: "Uploads of PDFs over roughly 5MB fail with a generic error.",
      createdAt: hoursAgo(20),
    },
    {
      title: "How do I change my account email?",
      description: "I switched jobs and want to use my personal email for login instead. I can't find the setting.",
      status: "resolved", priority: "low", category: "account", assignedTo: agent._id,
      aiSummary: "Customer asks how to change the email address on their account.",
      createdAt: hoursAgo(72),
    },
    {
      title: "Dark mode for the dashboard",
      description: "Would love a dark theme option — I work late and the white background is harsh.",
      status: "open", priority: "low", category: "feature_request",
      aiSummary: "Request to add a dark mode theme to the dashboard.",
      createdAt: hoursAgo(30),
    },
  ];

  const docs = await Promise.all(
    samples.map(async (s) => {
      const doc = new Ticket({ assignedTo: null, ...s, aiStatus: "completed", createdBy: customer._id });
      await doc.validate();
      return { ...doc.toObject(), createdAt: s.createdAt, updatedAt: s.createdAt };
    }),
  );
  await Ticket.collection.insertMany(docs);

  console.log(`✔ Seeded users: customer@demo.com, agent@demo.com (password: ${DEMO_PASSWORD})`);
  console.log(`✔ Seeded ${samples.length} sample tickets`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
