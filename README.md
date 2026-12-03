# SupportDesk Lite

[![CI](https://github.com/VeraIkhalo/support-desk/actions/workflows/ci.yml/badge.svg)](https://github.com/VeraIkhalo/support-desk/actions/workflows/ci.yml)

A support ticketing app where customers open tickets and agents triage and resolve them. Each new ticket is classified by an LLM, which sets its category, urgency and a one-line summary. It works with free tiers (Gemini, Groq) or OpenAI, and runs without an AI key too.

**Live demo:** https://support-desk-ivory.vercel.app (demo logins below)

![Agent dashboard](docs/screenshots/agent-dashboard.png)

| Customer view | Ticket detail | Mobile |
| --- | --- | --- |
| ![Customer tickets](docs/screenshots/customer-tickets.png) | ![Ticket detail](docs/screenshots/ticket-detail.png) | ![Agent dashboard on mobile](docs/screenshots/agent-mobile.png) |

## Stack

Next.js 16 (App Router, Route Handlers, `proxy.ts`), TypeScript, Tailwind CSS v4 + daisyUI 5, TanStack Query, MongoDB + Mongoose, Zod, an OpenAI-compatible LLM called server-side, JWT (`jose`) in an httpOnly cookie, bcrypt. Tested with Vitest and Playwright on GitHub Actions.

## Features

- **Auth**: register, login and logout. The JWT lives in an `httpOnly`, `SameSite=Lax` cookie that is `Secure` in production. Passwords are hashed with bcrypt. Public sign-up creates customers. Every API request re-reads the user's role from the database, so role changes and removed accounts take effect immediately instead of waiting for the token to expire.
- **Rate limiting**: login is limited to 10 attempts per 15 minutes per IP and sign-up to 5 per hour. Counters are stored in MongoDB with a TTL index, so limits hold across serverless instances. Blocked requests get a `429` with `Retry-After`.
- **Roles**: customers, agents and admins. Admins can do everything agents can, plus manage users and change roles from the Users page. Admins can't change their own role and the last admin can't be demoted.
- **Customers** create tickets and only ever see their own.
- **Agents** see every ticket, filter by status, priority and assignee ("Assigned to me", "Unassigned"), assign tickets to themselves or other staff, and move tickets between open, in progress and resolved. Moving an unassigned ticket to in progress assigns it to you.
- **Activity history**: every ticket has a staff-only timeline of who created it, assigned it, changed its status or added an internal note.
- **Conversation**: customers and agents can reply on a ticket. Agents and admins can also leave internal notes, which are filtered out on the server so customers never receive them. A customer reply on a resolved ticket reopens it.
- **AI triage**: when a ticket is created it is saved first, then sent to the LLM with an 8 second timeout. The response is validated with Zod. If the call fails, times out or returns junk, the ticket is kept and marked `aiStatus: "failed"`.
- **Access control**: `proxy.ts` guards pages and the tickets API, and every route handler checks the session and role again. Other customers' tickets return 404 rather than 403 so ids can't be probed.
- Loading skeletons, empty states, error states with retry, and a responsive layout (table on desktop, cards on mobile).

## Project structure

```
app/
  api/auth/{register,login,logout,me}/route.ts
  api/tickets/route.ts            GET list (scoped by role, filters, pagination), POST create
  api/tickets/[id]/route.ts       GET one, PATCH status/assignee (staff)
  api/tickets/[id]/comments/      GET thread, POST reply or internal note
  api/tickets/[id]/events/        GET activity timeline (staff)
  api/users/                      list users, change roles (admin), assignable staff
  login/ register/                auth pages
  tickets/                        customer home: my tickets + new ticket form
  tickets/[id]/                   ticket detail (agents can change status)
  agent/                          staff ticket dashboard with filters
  admin/users/                    admin user management
components/                       Navbar, AuthForm, tickets/*, states/*
lib/
  services/                       business logic: auth, users, tickets, comments, activity, AI triage, rate limiting
  models/                         Mongoose models: User, Ticket, Comment, TicketEvent, RateLimit
  validators/                     Zod schemas
  auth/                           JWT signing/verification and cookie helpers
  db.ts                           cached Mongo connection for serverless
  http.ts                         AppError and consistent JSON errors
  hooks/                          TanStack Query hooks
proxy.ts                          route protection
scripts/seed.ts                   demo data
tests/
  unit/                           validators, JWT, proxy rules, AI parsing
  integration/                    services against an in-memory MongoDB
  e2e/                            Playwright browser flows
```

Route handlers only parse input, check the session, call a service and return JSON. The rules (ownership, roles, AI enrichment, rate limits) live in `lib/services`, so they can be reused from background jobs or another API later.

## Local setup

Requires Node.js 22+ and a MongoDB database (the Atlas free tier works).

```bash
npm install
cp .env.example .env.local
npm run seed
npm run dev
```

| Variable | Required | Notes |
| --- | --- | --- |
| `MONGODB_URI` | yes | Include the database name, e.g. `...mongodb.net/supportdesk?retryWrites=true&w=majority` |
| `JWT_SECRET` | yes | 32+ random characters: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `AI_API_KEY` | no | Without it tickets save normally and show "AI triage unavailable". `OPENAI_API_KEY` also works |
| `AI_BASE_URL` | no | OpenAI-compatible endpoint. Gemini: `https://generativelanguage.googleapis.com/v1beta/openai/`, Groq: `https://api.groq.com/openai/v1`, unset for OpenAI |
| `AI_MODEL` | no | e.g. `gemini-3.5-flash-lite`, `llama-3.3-70b-versatile`, `gpt-4o-mini` |

## Testing

```bash
npm test             # unit + integration (Vitest, in-memory MongoDB, no setup needed)
npm run test:e2e     # browser tests (Playwright), see below
npm run typecheck
```

- **Unit**: Zod validators, JWT signing and tamper/expiry rejection, `proxy.ts` redirect rules, and AI response parsing with the provider mocked (valid JSON, code fences, unknown values, timeouts, junk output).
- **Integration**: the auth, ticket, comment and rate-limit services against a real in-memory MongoDB. Covers customers only seeing their own tickets, agent filters and pagination, status changes and assignment, the AI failure fallback, internal notes staying hidden from customers, reopening on reply, and rate-limit windows.
- **End-to-end**: a customer opens a ticket; an agent replies, adds an internal note and resolves it; the customer sees the reply but not the note, and their reply reopens the ticket. Also checks role redirects and login errors.

The e2e tests run against a production build. Point them at a disposable database, never your real one:

```bash
npx playwright install chromium
MONGODB_URI=mongodb://localhost:27017/supportdesk-e2e JWT_SECRET=any-long-test-secret-value-1234567890 AI_API_KEY= npm run seed
MONGODB_URI=mongodb://localhost:27017/supportdesk-e2e JWT_SECRET=any-long-test-secret-value-1234567890 AI_API_KEY= npm run build
MONGODB_URI=mongodb://localhost:27017/supportdesk-e2e JWT_SECRET=any-long-test-secret-value-1234567890 AI_API_KEY= npm run test:e2e
```

GitHub Actions runs both suites on every push and pull request, with MongoDB as a service container.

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
| GET | `/api/tickets` | signed in | `?status=&priority=&assignee=me\|unassigned&page=&pageSize=` (customers only get their own) |
| POST | `/api/tickets` | customer | `{ title, description }` |
| GET | `/api/tickets/:id` | owner or staff | – |
| PATCH | `/api/tickets/:id` | staff | `{ status?, assignedTo? }` (`assignedTo` is a staff user id or `null`) |
| GET | `/api/tickets/:id/comments` | owner or staff | internal notes are only returned to staff |
| POST | `/api/tickets/:id/comments` | owner or staff | `{ body, internal? }` (`internal` is ignored for customers) |
| GET | `/api/tickets/:id/events` | staff | activity timeline |
| GET | `/api/users` | admin | `?role=&q=` |
| PATCH | `/api/users/:id` | admin | `{ role }` |
| GET | `/api/users/assignable` | staff | agents and admins who can be assigned tickets |

"Staff" means agents and admins.

Errors are always `{ error: string, details?: Record<field, message> }`.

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
- The ticket goes through the same AI triage and SLA setup as tickets created in the app, and is marked "via email".
- `messageId` is stored on the ticket with a unique index, so if n8n retries or polls the same email twice you get the existing ticket back (`200`) instead of a duplicate (`201`).
- `name` is optional and overrides the display name taken from `from`.

**Setting it up in n8n**

1. Set `INTEGRATION_SECRET` in Vercel (and `.env.local`) and redeploy.
2. In n8n, import [`docs/n8n-email-to-ticket.json`](docs/n8n-email-to-ticket.json) (Workflows → Import from file).
3. **Gmail Trigger**: connect your Gmail account, keep *Simplify* off so the full body comes through, and edit the search filter (`to:support@yourcompany.com -from:me`) to match your support inbox.
4. **HTTP Request**: create a *Header Auth* credential with name `x-integration-secret` and your secret as the value, and change the URL to your deployment.
5. Send a test email, run the workflow once, then activate it.

The request body the HTTP node sends is:

```js
{
  from: $json.from.value[0].address,
  name: $json.from.value[0].name,
  subject: $json.subject,
  body: $json.text,
  messageId: $json.messageId
}
```

Customers created from email get a random password. They can't log in until password reset exists (see the roadmap); until then agents handle the conversation by replying on the ticket.

## Roadmap

- Email notifications on status changes
- Text search, sorting and cursor-based pagination
- Run AI triage in the background and let agents re-run it
- AI-suggested replies based on resolved tickets
- Password reset
- File attachments
- SLA timers and basic reporting
