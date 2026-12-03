# SupportDesk Lite

A minimal, AI-assisted support ticketing app. Customers open tickets; agents triage and resolve them. Every new ticket is auto-classified by an LLM (category, urgency, one-line summary). Works with free tiers (Groq, Gemini) or OpenAI, and runs fine with no AI key at all.

**Live demo:** https://support-desk-ivory.vercel.app (demo logins below)

## Stack

Next.js 16 (App Router, Route Handlers, `proxy.ts`) · TypeScript · Tailwind CSS v4 + daisyUI 5 · TanStack Query · MongoDB + Mongoose · Zod · any OpenAI-compatible LLM — Groq, Gemini or OpenAI (server-side only) · JWT (`jose`) in an httpOnly cookie · bcrypt

## Features

- **Auth**: register / login / logout. JWT in an `httpOnly`, `SameSite=Lax`, `Secure` (in production) cookie. Passwords hashed with bcrypt. Public sign-up creates **customers**; agents are provisioned (seed script).
- **Customers**: create tickets, see only their own.
- **Agents**: see all tickets, filter by status / priority, change status (open → in progress → resolved). Moving a ticket to _in progress_ assigns it to that agent if it's unassigned.
- **AI triage**: on create, the server calls the configured LLM (8s timeout, no retries) to set category, urgency (stored as `priority`) and a summary. If the call fails or times out, the ticket is still saved (`aiStatus: "failed"`).
- **Protection**: `proxy.ts` guards pages and `/api/tickets/*`; every route handler re-checks the session and role.
- Loading skeletons, empty states, error states with retry, responsive layout (table on desktop, cards on mobile).

## Project structure

```
app/
  api/auth/{register,login,logout,me}/route.ts
  api/tickets/route.ts            GET list (role-scoped, filters, pagination) · POST create
  api/tickets/[id]/route.ts       GET one · PATCH status (agents)
  login/ register/                auth pages
  tickets/                        customer home: my tickets + new ticket form
  tickets/[id]/                   ticket detail (agents can change status)
  agent/                          agent dashboard with filters
  layout.tsx providers.tsx error.tsx not-found.tsx globals.css
components/                       Navbar, AuthForm, tickets/*, states/*
lib/
  services/                       business logic (auth, ticket, ai) — no HTTP here
  models/                         Mongoose models: User, Ticket
  validators/                     Zod schemas
  auth/jwt.ts                     sign/verify (runtime-agnostic, used by proxy)
  auth/session.ts                 cookie helpers, requireSession()
  db.ts                           cached Mongo connection (serverless-safe)
  http.ts                         AppError + uniform JSON error handling
  hooks/use-tickets.ts            TanStack Query hooks
  constants.ts types.ts           shared, client-safe
proxy.ts                          route protection (Next 16's name for middleware)
scripts/seed.ts                   demo data
```

Route handlers are thin: **parse → authorize → call a service → return JSON**. All rules (ownership, role checks, AI enrichment) live in `lib/services`, so they can be reused by future jobs, webhooks or a separate API.

## Local setup

Requirements: Node.js 22+ and a MongoDB database (Atlas free tier works).

```bash
npm install
cp .env.example .env.local      # then fill in the values
npm run seed                    # demo users + sample tickets
npm run dev                     # http://localhost:3000
```

| Variable | Required | Notes |
| --- | --- | --- |
| `MONGODB_URI` | yes | Include the DB name, e.g. `...mongodb.net/supportdesk?retryWrites=true&w=majority` |
| `JWT_SECRET` | yes | 32+ random chars: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `AI_API_KEY` | optional | Without it, tickets save normally and show "AI triage unavailable". `OPENAI_API_KEY` also accepted |
| `AI_BASE_URL` | optional | OpenAI-compatible endpoint. Groq: `https://api.groq.com/openai/v1` · Gemini: `https://generativelanguage.googleapis.com/v1beta/openai/` · unset = OpenAI |
| `AI_MODEL` | optional | e.g. `llama-3.3-70b-versatile` (Groq), `gemini-3.5-flash-lite` (Gemini), `gpt-4o-mini` (OpenAI) |

## Demo logins

| Role | Email | Password |
| --- | --- | --- |
| Customer | `customer@demo.com` | `demo1234` |
| Agent | `agent@demo.com` | `demo1234` |

The login page has one-click buttons to fill these in.

## API

| Method | Path | Who | Body / query |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | public | `{ name, email, password }` |
| POST | `/api/auth/login` | public | `{ email, password }` |
| POST | `/api/auth/logout` | any | – |
| GET | `/api/auth/me` | signed in | – |
| GET | `/api/tickets` | signed in | `?status=&priority=&page=&pageSize=` (customers get only their own) |
| POST | `/api/tickets` | customer | `{ title, description }` |
| GET | `/api/tickets/:id` | owner or agent | – |
| PATCH | `/api/tickets/:id` | agent | `{ status: "open" \| "in_progress" \| "resolved" }` |

Errors are always `{ error: string, details?: Record<field, message> }`.

## Roadmap

- Ticket comments / conversation thread and internal agent notes
- Assign tickets to specific agents; "my queue" view
- Email notifications on status changes (e.g. Resend)
- Text search and sorting; cursor-based pagination
- Run AI triage in the background (Vercel Queues / `after()`) and let agents re-run it
- AI-suggested replies drawing on resolved tickets
- Admin role to invite agents; password reset; rate limiting on auth routes
- Attachments (Vercel Blob)
- Tests (Vitest for services, Playwright for flows) and CI
- SLA timers and basic reporting
