# SupportDesk

[![CI](https://github.com/VeraIkhalo/support-desk/actions/workflows/ci.yml/badge.svg)](https://github.com/VeraIkhalo/support-desk/actions/workflows/ci.yml)

A customer support help desk. Customers open tickets from the web or by email, an LLM triages each one, and agents work the queue with assignment, SLA timers, live chat, AI-drafted replies and in-app notifications. Admins manage the team and watch the numbers on a dashboard.

**Live demo:** https://support-desk-ivory.vercel.app (demo logins below)

![Admin dashboard](docs/screenshots/admin-dashboard.png)

| Agent queue | Ticket detail | Customer view | Mobile |
| --- | --- | --- | --- |
| ![Agent queue with SLA badges](docs/screenshots/agent-dashboard.png) | ![Ticket detail](docs/screenshots/ticket-detail.png) | ![Customer tickets](docs/screenshots/customer-tickets.png) | ![Agent queue on mobile](docs/screenshots/agent-mobile.png) |

## Stack

Next.js 16 (App Router, Route Handlers, `proxy.ts`), TypeScript, Tailwind CSS v4 + daisyUI 5, TanStack Query, MongoDB + Mongoose, Zod, JWT (`jose`) in an httpOnly cookie, bcrypt, Pusher Channels for real-time chat, and an OpenAI-compatible LLM (Gemini, Groq or OpenAI) called server-side. Tested with Vitest and Playwright, linted with ESLint, run on GitHub Actions, deployed on Vercel.

## Features

**Tickets and roles**
- Three roles: customers, agents and admins. Public sign-up creates customers; admins promote people from the Users page. Admins can't change their own role and the last admin can't be demoted.
- Customers create tickets and only ever see their own. Other customers' tickets return 404 rather than 403, so ids can't be probed.
- Agents see the whole queue and filter by status, priority, assignee ("Assigned to me", "Unassigned") and SLA ("At risk", "Breached"). They assign tickets to themselves or other staff and move them between open, in progress and resolved. Moving an unassigned ticket to in progress assigns it to you.
- Every ticket has a staff-only activity timeline: created, assigned, status changes and internal notes.

**Conversation and live chat**
- Customers and staff reply on the ticket. Staff can also leave internal notes, which the server filters out before anything reaches a customer. A customer reply on a resolved ticket reopens it.
- Live chat per ticket between the customer and the assigned agent (admins can join too). Messages are stored in MongoDB, so chat history lives next to the ticket and feeds AI reply drafts and notifications directly.
- New messages arrive instantly through a private Pusher channel per ticket. The server only authorizes a subscription for people allowed in that chat, so other agents can't listen in. Without Pusher keys, chat still works by refreshing every few seconds. Chat opens once an agent is assigned, reassigning a ticket moves access to the new agent straight away, and an agent's first chat message counts as the first response for the SLA. Sending is limited to 30 messages a minute per person.

**AI**
- **Triage**: each new ticket is saved first, then sent to the LLM with an 8 second timeout. The category, urgency and one-line summary are validated with Zod. If the call fails or returns junk, the ticket is kept and marked "AI triage unavailable".
- **Suggested replies**: staff click *Suggest reply* to get a draft in the reply box, written from the ticket, the recent conversation, internal notes (used as context but never quoted) and recent chat messages. The draft is always editable and is never sent automatically. Limited to 20 drafts per hour per agent.

**SLA and notifications**
- First-response SLA by urgency: high 1 hour, medium 8 hours, low 24 hours. Badges show *On track*, *At risk* (75% of the time used), *Breached*, or *Met*, and update live. Deadlines are stored on the ticket, so the "SLA breached" and "SLA at risk" filters run as database queries.
- In-app notifications for assignments, status changes, replies, internal notes (staff only) and chat messages, with an unread count on the bell in the navbar. Unread chat messages on a ticket collapse into one notification.

**Admin dashboard**
- Cards for total, open, in progress and resolved tickets, average first-response time and average resolution time.
- Charts for tickets by category, by urgency, and created per day over the last 30 days, each with a table view. Everything comes from a single MongoDB `$facet` aggregation.

**Email to ticket**
- `POST /api/integrations/email-ticket` creates a ticket from an email, finding or creating the customer, running the same triage and SLA setup, and ignoring duplicates by message id. A ready-made n8n workflow (Gmail Trigger → HTTP Request) is included. See [Email to ticket](#email-to-ticket-n8n).

**Security**
- JWT in an `httpOnly`, `SameSite=Lax` cookie that is `Secure` in production. Every API request re-reads the user's role from the database, so role changes and deleted accounts take effect immediately.
- `proxy.ts` guards pages and APIs, and every route handler checks the session and role again.
- Every request body and query string is validated with Zod. Errors always look like `{ error, details? }`, and unexpected errors never leak internals.
- Rate limits stored in MongoDB with a TTL index, so they hold across serverless instances: login 10 per 15 minutes per IP, sign-up 5 per hour, AI drafts 20 per hour per agent. Blocked requests get `429` with `Retry-After`.
- Security headers on every response: Content Security Policy (allowing only Pusher for real-time updates), HSTS, `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a locked-down permissions policy. API responses are `no-store`.
- The email integration is authenticated with a shared secret compared in constant time.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js pages<br/>TanStack Query"]
  end

  subgraph Vercel["Next.js on Vercel"]
    PX["proxy.ts<br/>session + role guard"]
    RH["Route handlers<br/>/api/*"]
    SV["lib/services<br/>business rules"]
  end

  N8N["n8n<br/>Gmail Trigger"] -- "x-integration-secret" --> RH
  UI -- "JWT cookie" --> PX --> RH --> SV
  SV --> DB[("MongoDB Atlas")]
  SV --> LLM["LLM API<br/>Gemini / Groq / OpenAI"]
  SV -- "publish new messages" --> PU["Pusher Channels"]
  PU -- "WebSocket, private channel per ticket" --> UI
```

Route handlers only parse input, check the session, call a service and return JSON. All the rules (ownership, roles, assignment, SLA, notifications, AI, rate limits) live in `lib/services`, so they can be reused from the email integration, scripts or background jobs.

```
app/
  api/auth/                       register, login, logout, me
  api/tickets/                    list + create, [id] get/update, comments, events, chat, suggest-reply
  api/users/                      list users and change roles (admin), assignable staff
  api/admin/stats/                dashboard numbers (admin)
  api/notifications/              list, mark read
  api/integrations/email-ticket/  email to ticket (shared secret)
  api/realtime/auth/              authorizes a browser to subscribe to a ticket's chat channel
  tickets/ agent/ admin/          customer, staff and admin pages
components/                       Navbar, NotificationBell, tickets/*, admin/*, states/*
lib/
  services/                       auth, users, tickets, comments, activity, chat, AI, SLA filters,
                                  notifications, analytics, email intake, rate limiting
  models/                         User, Ticket, Comment, TicketEvent, Notification, RateLimit
  validators/                     Zod schemas for every input
  sla.ts                          SLA targets and state, shared by server and browser
  maintenance/backfill.ts         fills new fields on existing tickets
proxy.ts                          route protection
scripts/                          seed and backfill
tests/                            unit, integration (incl. route handlers) and e2e
```

## Local setup

Requires Node.js 22+ and a MongoDB database (the Atlas free tier works).

```bash
npm install
cp .env.example .env.local      # then fill it in
npm run seed                    # demo users and tickets
npm run dev
```

Upgrading an existing database from an older version? Run `npm run backfill` once. It fills in first-response times, resolution times and SLA deadlines on old tickets and is safe to run again.

### Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `MONGODB_URI` | yes | Include the database name, e.g. `...mongodb.net/supportdesk?retryWrites=true&w=majority` |
| `JWT_SECRET` | yes | 32+ random characters: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `AI_API_KEY` | no | Enables triage and suggested replies. Without it tickets still save and show "AI triage unavailable". `OPENAI_API_KEY` also works |
| `AI_BASE_URL` | no | OpenAI-compatible endpoint. Gemini: `https://generativelanguage.googleapis.com/v1beta/openai/`, Groq: `https://api.groq.com/openai/v1`, unset for OpenAI |
| `AI_MODEL` | no | e.g. `gemini-3.5-flash-lite`, `llama-3.3-70b-versatile`, `gpt-4o-mini` |
| `PUSHER_APP_ID` | no | Makes chat instant. Without the four Pusher values, chat refreshes every few seconds. From a free [Pusher Channels](https://pusher.com/channels) app, under App Keys |
| `PUSHER_KEY` | no | Public key, sent to the browser |
| `PUSHER_SECRET` | no | Server-side only. Signs channel authorizations and events |
| `PUSHER_CLUSTER` | no | e.g. `eu`, `us2`, `ap2` |
| `INTEGRATION_SECRET` | no | Enables `/api/integrations/email-ticket`. Sent by n8n in the `x-integration-secret` header |

### Deploying to Vercel

1. Import the GitHub repo in Vercel. The defaults (Next.js, `npm run build`) are right.
2. Add the environment variables above for Production (and Preview if you use it).
3. In MongoDB Atlas, allow access from Vercel (Network Access → `0.0.0.0/0`, or Vercel's IP ranges on paid plans).
4. Run `npm run seed` against the production database from your machine to create the demo accounts, and `npm run backfill` if the database has older tickets.

## Testing

```bash
npm run lint
npm run typecheck
npm test             # unit + integration (Vitest, in-memory MongoDB, no setup needed)
npm run test:e2e     # browser tests (Playwright), see below
```

- **Unit**: Zod validators, JWT signing and tamper/expiry rejection, `proxy.ts` redirect rules, SLA calculations, and AI parsing and prompts with the provider mocked.
- **Integration**: every service against a real in-memory MongoDB: auth and sessions, ticket lifecycle, assignment, permissions, comments and internal notes, SLA deadlines and filters, notifications, analytics, rate limits, suggested replies, live chat access and delivery (Pusher mocked) and email intake. Route handlers are tested too, calling the real handlers with signed session cookies to check status codes, role checks and the error format.
- **End-to-end**: a customer opens a ticket; an agent replies, adds a note and resolves it; the customer sees the reply but not the note, and their reply reopens it. Also covers assignment, admin role changes, notifications, the SLA filter, a two-browser chat between customer and agent, other agents being kept out of the chat, role redirects, login errors and security headers.

The e2e tests run against a production build. Point them at a disposable database, never your real one:

```bash
npx playwright install chromium
export MONGODB_URI=mongodb://localhost:27017/supportdesk-e2e JWT_SECRET=any-long-test-secret-value-1234567890 AI_API_KEY=
npm run seed && npm run build && npm run test:e2e
```

GitHub Actions runs lint, typecheck, unit and integration tests, and the e2e suite (with MongoDB as a service container) on every push and pull request.

## Demo logins

| Role | Email | Password |
| --- | --- | --- |
| Customer | `customer@demo.com` | `demo1234` |
| Agent | `agent@demo.com` | `demo1234` |
| Agent | `agent2@demo.com` | `demo1234` |
| Admin | `admin@demo.com` | `demo1234` |

## API

| Method | Path | Who | Body / query |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | public | `{ name, email, password }` |
| POST | `/api/auth/login` | public | `{ email, password }` |
| POST | `/api/auth/logout` | any | – |
| GET | `/api/auth/me` | signed in | – |
| GET | `/api/tickets` | signed in | `?status=&priority=&assignee=me\|unassigned\|<id>&sla=breached\|at_risk&page=&pageSize=` (customers only get their own) |
| POST | `/api/tickets` | customer | `{ title, description }` |
| GET | `/api/tickets/:id` | owner or staff | – |
| PATCH | `/api/tickets/:id` | staff | `{ status?, assignedTo? }` (`assignedTo` is a staff user id or `null`) |
| GET | `/api/tickets/:id/comments` | owner or staff | internal notes are only returned to staff |
| POST | `/api/tickets/:id/comments` | owner or staff | `{ body, internal? }` (`internal` is ignored for customers) |
| GET | `/api/tickets/:id/events` | staff | activity timeline |
| GET | `/api/tickets/:id/chat` | owner or staff | chat history and real-time settings, or why chat isn't available |
| POST | `/api/tickets/:id/chat` | owner, assignee, admin | `{ body }`, 30 per minute per user |
| POST | `/api/realtime/auth` | owner, assignee, admin | `{ socketId, channelName }`, used by the Pusher client |
| POST | `/api/tickets/:id/suggest-reply` | staff | returns `{ draft }`, 20 per hour per user |
| GET | `/api/users` | admin | `?role=&q=` |
| PATCH | `/api/users/:id` | admin | `{ role }` |
| GET | `/api/users/assignable` | staff | agents and admins who can be assigned tickets |
| GET | `/api/admin/stats` | admin | dashboard numbers |
| GET | `/api/notifications` | signed in | latest 20 and the unread count |
| POST | `/api/notifications/read` | signed in | `{ ids: [...] }` or `{ all: true }` |
| POST | `/api/integrations/email-ticket` | `x-integration-secret` | `{ from, subject?, body, messageId?, name? }` |

"Staff" means agents and admins. Errors are always `{ error: string, details?: Record<field, message> }`.

## Email to ticket (n8n)

`POST /api/integrations/email-ticket` turns an email into a ticket. It's meant to be called by an automation tool, not a browser, so it has no session; it's protected by a shared secret instead.

```http
POST /api/integrations/email-ticket
x-integration-secret: <INTEGRATION_SECRET>
Content-Type: application/json

{
  "from": "Jamie Doe <jamie@example.com>",
  "subject": "Charged twice",
  "body": "Hi, I was charged twice this month...",
  "messageId": "<CAF=abc123@mail.gmail.com>"
}
```

- The secret is compared in constant time. Without `INTEGRATION_SECRET` set, the endpoint returns `503`.
- The sender is matched to an existing customer by email, or a new customer account is created. Emails from agent or admin addresses are refused (`422`).
- The ticket goes through the same AI triage and SLA setup as tickets created in the app, and is marked "via email". `Re:` and `Fwd:` prefixes are stripped from the subject, and a missing subject falls back to the first line of the body.
- `messageId` is stored on the ticket with a unique index, so if n8n retries or polls the same email twice you get the existing ticket back (`200`) instead of a duplicate (`201`).

**Setting it up in n8n**

1. Set `INTEGRATION_SECRET` in Vercel (and `.env.local`) and redeploy.
2. In n8n, import [`docs/n8n-email-to-ticket.json`](docs/n8n-email-to-ticket.json) (Workflows → Import from file).
3. **Gmail Trigger**: connect your Gmail account, keep *Simplify* off so the full body comes through, and edit the search filter (`to:support@yourcompany.com -from:me`) to match your support inbox.
4. **HTTP Request**: create a *Header Auth* credential with name `x-integration-secret` and your secret as the value, and change the URL to your deployment.
5. Send a test email, run the workflow once, then activate it.

The HTTP node sends:

```js
{
  from: $json.from.value[0].address,
  name: $json.from.value[0].name,
  subject: $json.subject,
  body: $json.text,
  messageId: $json.messageId
}
```

Customers created from email get a random password. They can't log in until password reset exists (see the roadmap); until then agents handle the conversation on the ticket.

## Roadmap

- Password reset and email verification, which also lets email-created customers log in
- Email replies: send agent replies back to the customer by email and thread their answers onto the ticket
- Run AI triage in a background job and let agents re-run it
- Business hours and pause-on-waiting-for-customer for SLA timers
- Full-text search and cursor-based pagination
- File attachments
- **Multi-tenant (planned)**
  - Add an `Organization` model and an `organizationId` on users, tickets, comments, events, notifications and rate limits, with compound indexes that start with `organizationId`.
  - Put the organization id in the JWT and have `requireSession` return it. Services take it as a required argument and add it to every query through one helper, so cross-tenant access can't happen by forgetting a filter. Tests would assert that every model query is scoped.
  - Resolve the tenant from a subdomain (`acme.supportdesk.app`) in `proxy.ts`, and check it matches the session.
  - Per-organization settings: SLA targets, categories, AI on/off, branding, and an integration secret per organization, so emails are routed to the right tenant.
  - Prefix real-time channel names with the organization id and check it when authorizing subscriptions.
  - Admins become organization admins, plus a separate platform-owner role for support and billing.
