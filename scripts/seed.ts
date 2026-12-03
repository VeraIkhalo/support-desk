import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "../lib/db";
import { User } from "../lib/models/User";
import { Ticket } from "../lib/models/Ticket";
import { RateLimit } from "../lib/models/RateLimit";
import { Comment } from "../lib/models/Comment";
import { TicketEvent } from "../lib/models/TicketEvent";
import { ChatMessage } from "../lib/models/ChatMessage";
import { Notification } from "../lib/models/Notification";
import { backfillTicketTimings } from "../lib/maintenance/backfill";

try {
  process.loadEnvFile(".env.local");
} catch {}

const DEMO_PASSWORD = "demo1234";

async function upsertUser(name: string, email: string, role: "customer" | "agent" | "admin") {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  return User.findOneAndUpdate(
    { email },
    { name, email, role, passwordHash },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  );
}

async function main() {
  await connectDB();
  await Promise.all([User.syncIndexes(), Ticket.syncIndexes(), RateLimit.syncIndexes(), Comment.syncIndexes(), TicketEvent.syncIndexes()]);

  const customer = await upsertUser("Casey Customer", "customer@demo.com", "customer");
  const agent = await upsertUser("Alex Agent", "agent@demo.com", "agent");
  const secondAgent = await upsertUser("Jordan Agent", "agent2@demo.com", "agent");
  const admin = await upsertUser("Avery Admin", "admin@demo.com", "admin");

  const oldTickets = await Ticket.find({ createdBy: customer._id }).distinct("_id");
  await Comment.deleteMany({ ticket: { $in: oldTickets } });
  await TicketEvent.deleteMany({ ticket: { $in: oldTickets } });
  await ChatMessage.deleteMany({ ticket: { $in: oldTickets } });
  await Notification.deleteMany({ ticket: { $in: oldTickets } });
  await Ticket.deleteMany({ _id: { $in: oldTickets } });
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
      status: "open", priority: "low", category: "feature_request", assignedTo: secondAgent._id,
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

  const pdfTicket = docs[1]._id;
  const resolvedTicket = docs[2]._id;
  const conversation = [
    { ticket: pdfTicket, author: agent._id, internal: false, createdAt: hoursAgo(19),
      body: "Thanks for reporting this. Could you tell me which browser you are using and roughly how large the file is?" },
    { ticket: pdfTicket, author: customer._id, internal: false, createdAt: hoursAgo(18),
      body: "Chrome on Windows. The file is about 7MB." },
    { ticket: pdfTicket, author: agent._id, internal: true, createdAt: hoursAgo(17),
      body: "Reproduced with an 8MB file. Upload limit looks like 5MB in the API config, raising with the dev team." },
    { ticket: resolvedTicket, author: agent._id, internal: false, createdAt: hoursAgo(70),
      body: "You can change it under Settings > Account > Email. You will get a confirmation link at the new address." },
  ];
  await Comment.collection.insertMany(conversation.map((c) => ({ ...c, updatedAt: c.createdAt })));

  await ChatMessage.collection.insertMany([
    { ticket: pdfTicket, author: customer._id, body: "Hi, is there any update on the PDF upload problem?", createdAt: hoursAgo(2) },
    { ticket: pdfTicket, author: agent._id, body: "Hi Casey, the dev team is raising the upload limit today. I will message you here once it is live.", createdAt: hoursAgo(1.9) },
    { ticket: pdfTicket, author: customer._id, body: "Great, thank you!", createdAt: hoursAgo(1.8) },
  ]);

  const created = docs.map((d) => ({ ticket: d._id, actor: customer._id, type: "created", from: null, to: null, createdAt: d.createdAt }));
  const history = [
    { ticket: pdfTicket, actor: agent._id, type: "assigned", from: null, to: "Alex Agent", createdAt: hoursAgo(19.5) },
    { ticket: pdfTicket, actor: agent._id, type: "status_changed", from: "Open", to: "In progress", createdAt: hoursAgo(19.5) },
    { ticket: pdfTicket, actor: agent._id, type: "note_added", from: null, to: null, createdAt: hoursAgo(17) },
    { ticket: docs[3]._id, actor: admin._id, type: "assigned", from: null, to: "Jordan Agent", createdAt: hoursAgo(29) },
    { ticket: resolvedTicket, actor: admin._id, type: "assigned", from: null, to: "Alex Agent", createdAt: hoursAgo(71) },
    { ticket: resolvedTicket, actor: agent._id, type: "status_changed", from: "Open", to: "Resolved", createdAt: hoursAgo(69) },
  ];
  await TicketEvent.collection.insertMany([...created, ...history]);
  await backfillTicketTimings();

  console.log(`✔ Seeded users: customer@demo.com, agent@demo.com, agent2@demo.com, admin@demo.com (password: ${DEMO_PASSWORD})`);
  console.log(`✔ Seeded ${samples.length} sample tickets and ${conversation.length} comments`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
