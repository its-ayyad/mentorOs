# MentorOS

A personal operating system for an aspiring software engineer. You talk to your
mentor in **Claude Duet**; Claude keeps MentorOS up to date through a scoped MCP
connector. The app shows the result: priorities, today's plan, progress, your
roadmap and what needs work, with goals, resources, test results, practice,
reviews and analytics behind it.

You never have to rate yourself or fill in a long questionnaire. What you say is
stored as *stated*, what you demonstrate as *observed* with its evidence, and a
skill without a test result is **Not assessed**.

- **Stack:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4,
  Supabase (Postgres + Auth + RLS), Web Push, installable PWA. Times are in
  `Asia/Amman` by default (changeable per user).
- **Free-first:** runs on Supabase Free + Vercel Hobby + a private GitHub repo.
  No paid APIs, no Anthropic API key, no Twilio.

---

## Contents

1. [What is implemented](#what-is-implemented)
2. [What has been tested](#what-has-been-tested-and-what-has-not)
3. [Run it locally](#run-it-locally)
4. [Set up Supabase](#set-up-supabase)
5. [Deploy to Vercel](#deploy-to-vercel)
6. [Notifications and scheduling](#notifications-and-scheduling)
7. [Install on iPhone](#install-on-iphone)
8. [Connect Claude (MCP)](#connect-claude-mcp)
9. [Google Workspace](#google-workspace)
10. [Security model](#security-model)
11. [Your data: export and delete](#your-data-export-and-delete)
12. [Development](#development)
13. [Limitations and next steps](#limitations-and-next-steps)

---

## What is implemented

| Area | Page | What it does |
|---|---|---|
| Dashboard | `/` | Next task, current priorities, today's plan, the top of your roadmap, areas that need improvement (with their evidence) and the last 7 days. Pending schedule proposals appear on top. |
| Talk to your mentor | `/mentor` | Ready-made messages to paste into Claude Duet, connection status and setup, and a context export for when Claude isn't connected. There is **no chat in MentorOS**: it has no AI model and doesn't pretend to. |
| Onboarding & profile | `/onboarding`, `/profile` | Onboarding is one short, optional form: name, what you're working towards, hours, day start and end, timezone. The profile then builds up from conversations, tests and projects. Each entry shows whether you said it or it was observed, where it came from and its evidence. You can correct or remove anything. The older detailed fields remain as optional sections, and earlier answers are kept. |
| Goals | `/goals`, `/goals/[id]` | Long-term → annual → quarterly → monthly → weekly goals with parent links, priority, deadline, measurable success criteria and metric, status, progress history, related skills and projects. Linked daily tasks. An alignment card shows how much logged time went to your P1–P2 goals and which top goals are being neglected. |
| Resource library | `/resources` | Udemy, books, YouTube, docs, PDFs, GitHub, projects, online. Add by name or link, by telling Claude, or by importing **CSV, PDF, Word, Markdown or text files** or a pasted list. Common CSV headers (Title, Author, Link…) are understood. Files are read in your browser and never uploaded; you review every row before it is saved, and duplicates are skipped. CSV export. Owned resources are recommended first everywhere. |
| Skill assessments | `/skills`, `/skills/[key]` | A record of real results for 14 skills: quizzes graded on the server (level 3 at most), mentor assessments with what was tested, and earlier practical evidence. No self-rating. You can submit work (a repository, pull request or contest result) without a level; your mentor reviews it and records the result. Things you've said about a skill are shown separately and never counted. |
| Engineering roadmap | `/roadmap` | Skills in prerequisite order with level or "Not assessed", next topics, owned resources and project ideas. "Focus next" follows your goals and results; an unassessed skill is treated as unknown, not as zero. |
| Coding trainer | `/trainer` | Log attempts from Codeforces, LeetCode, AtCoder, CSES, HackerRank, Kattis, SPOJ or custom: time, difficulty, topics, independent or not, hints, solution, complexity, mistakes (categorised), lessons. **Codeforces problems can be verified via the official API** (title, rating, tags). Mistake journal, recurring-weakness detection, a re-solve queue (3 days later unless solved alone without hints). Titles are never guessed and code is never executed. |
| Daily planner | `/planner` | Morning check-in (energy, available hours, priorities, new commitments), classes/appointments (manual or `.ics` import with weekly/daily recurrence), deterministic schedule generator (fixed commitments first, then tasks, re-solves and owned resources by priority and energy, with breaks), **drag-and-drop reordering** (mouse, touch and keyboard; times reflow around fixed blocks), done/skip/undo, Claude proposals that only apply after you approve. |
| Activity log | `/log` | Voluntary study/practice/focus/break sessions, notes, wins, distractions and missed commitments. Completing a planned block logs a session automatically; undoing it removes that session. |
| Reviews | `/reviews` | Daily, weekly and monthly reviews: facts computed from your logs plus your own reflections. |
| Analytics | `/analytics` | Study minutes per day, coding problems per week (alone vs. with help), demonstrated skill levels, plan completion, streak, alignment. Every chart has a data-table view. |
| Settings & integrations | `/settings` | System status, push subscription per device, notification schedule, planner defaults, Claude connector tokens, Google Workspace status, export, delete all data, delete account. |
| PWA | — | Web app manifest, icons (incl. maskable and Apple touch icon), service worker for push and an offline page. Personal data is never cached by the service worker. |
| MCP connector | `/api/mcp` | 25 narrowly scoped tools behind personal access tokens (see [Connect Claude](#connect-claude-mcp)). |

**Demo mode.** With no Supabase variables, `npm run dev` stores data in
`.data/mentoros-demo.json` (git-ignored), without login, so you can try
everything immediately. Demo mode refuses to run on Vercel or in production
builds (unless `MENTOROS_ALLOW_DEMO=true` on your own machine).

The app contains **no sample data**. Everything you see comes from what you enter.

---

## What has been tested (and what has not)

**Automated (`npm test`, 71 tests, all passing):**

- The real SQL migrations run on Postgres (PGlite) with a Supabase-auth stub:
  RLS is enabled on every table; user A cannot read, update, delete or insert
  user B's rows; cross-user foreign keys are rejected; the `anon` role has no
  access; signup creates a profile; deleting a user cascades.
- Timezone maths for Asia/Amman, schedule generation and reflow, ICS parsing with
  recurrence, CSV round-trip, problem-URL parsing, Codeforces API parsing and
  caching, re-solve rules, weakness detection, quiz grading (including that
  answers cannot be guessed from their position), self vs. demonstrated levels,
  roadmap ordering, unassessed skills never getting a level, improvement areas,
  resource list and CSV parsing, duplicate detection, notification due-times, streaks, alignment (no double
  counting), onboarding validation.
- The MCP server via the official MCP client: tool list (no delete/email/send
  tools), owner-only data, scope refusal, input validation, proposals are not
  applied, calendar upsert, a separate scope for each kind of write, observed
  facts and assessments refused without a basis, no duplicates, and reviews not
  overwriting what you wrote.

**Conversation-first flow, in a browser on a production build with a separate TEST
data file:** the short onboarding; creating a token on `/mentor`; nine tool calls
over HTTP (facts, goal, resource, assessment, coding attempt, check-in, task,
schedule proposal, roadmap) and their results on the dashboard, profile and skill
pages; importing a Word, a PDF and a CSV file together, with duplicates skipped;
submitting work for review; a quiz; every page loading; mobile width on the main pages.

**Earlier, in a browser, in demo mode (clearly-labelled TEST data, deleted afterwards):**
the original onboarding; goals with progress history and linked tasks; resources incl. CSV
import and export; skill quiz; coding trainer with **live
Codeforces API verification** (problem 4A returned "Watermelon", rating 800);
planner check-in → generate → keyboard drag-and-drop reorder (persisted and
re-timed) → done/undo; Claude proposal created over MCP and approved in the UI;
calendar events imported over MCP (upsert verified) and from an `.ics` file;
activity log; daily review; profile edits and timezone validation; analytics
charts; mobile layout and menu; export endpoints (`all`, `context.md`,
`resources.csv`, token hashes excluded); delete-all-data.
Over HTTP: `/api/mcp` returns 401 without or with a wrong token, 405 for GET,
works with a valid bearer token, and refuses tools outside the token's scopes;
`/api/cron/notifications` returns 401 without the secret and 200 with it.
`npm run typecheck`, `npm run lint` and `npm run build` pass with no warnings.

**Not tested (needs your accounts or a device):**

- **Supabase mode** (real sign-up, login, RLS on your project). The schema and
  RLS were tested on Postgres, but not against a live Supabase project.
- **Real push delivery.** VAPID keys and the endpoint work, but no notification
  has been delivered to a real phone or browser. Do not rely on reminders until
  you have tested them on your iPhone (see below).
- **Claude connecting to the deployed MCP endpoint.** The endpoint was tested with
  the official MCP client, not from claude.ai or Claude Duet.
- Vercel deployment and the Vercel/GitHub/pg_cron schedulers.

---

## Run it locally

Requirements: Node.js 20.9+ and npm.

```powershell
npm install
```

```powershell
npm run dev
```

Open http://localhost:3000. Without a `.env.local` it runs in demo mode.

To try push locally, generate keys and put the output in `.env.local`
(never commit it):

```powershell
npm run vapid:generate
```

Copy `.env.example` to `.env.local` and fill in what you need.

---

## Environment variables

| Variable | Needed for | Visible to browser |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | **required** | yes |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | **required** (`sb_publishable_…`) | yes, safe: RLS protects data |
| `SUPABASE_SECRET_KEY` | **required** for the Claude connector, scheduled reminders and account deletion (`sb_secret_…`) | **never** |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | notifications | yes |
| `VAPID_PRIVATE_KEY` | notifications | **never** |
| `VAPID_SUBJECT` | notifications (`mailto:` address or `https:` URL) | no |
| `CRON_SECRET` | scheduled reminders | **never** |
| `NOTIFICATION_WINDOW_MINUTES` | optional, default 60 | no |
| `NEXT_PUBLIC_APP_URL` | optional: address for confirmation links if the browser sends no Origin | yes |
| `MENTOROS_ALLOW_DEMO` | optional, local only: demo mode under `next start` | no |

**Legacy keys** still work: `NEXT_PUBLIC_SUPABASE_ANON_KEY` and
`SUPABASE_SERVICE_ROLE_KEY` are used only when the new variable is empty. Supabase
plans to retire those keys in early 2027, so use the new ones.

**Safeguards:** secrets are read in one `server-only` file (`src/lib/env.server.ts`).
The app refuses to start or build if a `NEXT_PUBLIC_*` variable holds a secret or
`service_role` key. Vercel sets `VERCEL` and `VERCEL_PROJECT_PRODUCTION_URL` itself.

**Redirect URLs** (Supabase → *Authentication → URL Configuration*). MentorOS uses one
path, `/auth/callback`, for the email confirmation link:

| Setting | Value |
|---|---|
| Site URL | `https://<your-app>.vercel.app` |
| Redirect URLs | `https://<your-app>.vercel.app/auth/callback` |
| | `http://localhost:3000/auth/callback` (local development) |

---

## Set up Supabase

1. Create a free project at https://supabase.com (pick a region near you, e.g. Frankfurt).
2. **Run the migrations, in order.** Open *SQL Editor*, paste and run
   each file in `supabase/migrations/`:
   1. `20261221000000_init.sql`: tables, RLS, policies
   2. `20261222000000_profile_facts.sql`: what your mentor knows about you
   3. `20261223000000_explicit_grants.sql`: exact table permissions

   Skip any you have already run: the first two are not repeatable. (Or with the
   Supabase CLI: `supabase link` then `supabase db push`. Don't mix the two ways;
   the CLI doesn't know about files you ran by hand.) Then
   [verify the result](#verify-security-on-your-real-project).
3. **Auth settings** (*Authentication → URL Configuration*): set the Site URL and
   Redirect URLs from the table [above](#environment-variables).
4. **Keys** (*Settings → API Keys*): copy the project URL, the **publishable** key
   (`sb_publishable_…`) and a **secret** key (`sb_secret_…`).
5. Put them in `.env.local` (local) and in Vercel (production). See
   [Environment variables](#environment-variables).

6. Start the app, open `/login` and **sign up** with your email and a password.
   Confirm the email (Supabase's built-in mailer is rate-limited on the free
   plan; you can also confirm the user in *Authentication → Users*).
7. **Close sign-ups** once your account exists: *Authentication → Sign In / Providers →
   disable "Allow new users to sign up"*. MentorOS is single-user by design; RLS
   would still isolate other users, but there is no reason to allow them.

### Verify security on your real project

The automated tests use a local Postgres, so they can't tell you how *your* Supabase
project is configured. Run these in its SQL Editor. All three only check, and every
row should say `PASS`:

| File | Checks |
|---|---|
| `supabase/verify/1_tables.sql` | Every table: RLS on, exactly four owner-only policies, no access for `anon`, exact permissions for the app and server |
| `supabase/verify/2_other_objects.sql` | Views, elevated functions, roles, `user_id` columns, the new-account trigger |
| `supabase/verify/3_behaviour.sql` | Tries to read, change, delete and insert as a visitor and as a stranger. Every attempt is undone |

*Advisors → Security Advisor* in the Supabase dashboard is a good second opinion.

Supabase Free pauses projects after a week of inactivity; using the app (or the
scheduler below) keeps it active.

---

## Deploy to Vercel

1. Push this repository to a **private** GitHub repo.
2. Import it at https://vercel.com/new (Hobby plan). Framework: Next.js; no build
   settings need changing.
3. Add the variables from [Environment variables](#environment-variables) under
   *Settings → Environment Variables*. Mark the secret ones as *Sensitive*. Generate
   fresh VAPID keys and a cron secret for production with `npm run vapid:generate`.
   `NEXT_PUBLIC_*` values are fixed at build time: redeploy after changing one.
4. Deploy, then update the Supabase Site URL / redirect URL to the final domain.

Without Supabase variables the deployed app shows a setup page instead of
falling back to demo mode, so your data never ends up on Vercel's disk.

---

## Notifications and scheduling

Reminders: morning plan, upcoming blocks and study sessions (lead time
configurable), afternoon progress check-in, evening review. Configure them in
*Settings*. The server computes what is due in your timezone, sends it with Web
Push, and records each one in `notification_log` so nothing is sent twice.

Something has to call `GET /api/cron/notifications` with
`Authorization: Bearer <CRON_SECRET>`. The free options:

| Scheduler | Frequency | Notes |
|---|---|---|
| **Vercel Cron** (`vercel.json`) | once a day (Hobby limit) | Configured for 05:00 UTC = 08:00 Amman: the morning reminder only. Vercel Hobby may run it any time within that hour. |
| **Supabase pg_cron + pg_net** | every 10 min | Recommended. Run `supabase/snippets/pg_cron_notifications.sql` in the SQL editor after replacing the two placeholders. The secret is stored in Supabase Vault. Set `NOTIFICATION_WINDOW_MINUTES=15`. |
| **GitHub Actions** (`.github/workflows/notifications.yml`) | every 30 min | Add repo secrets `MENTOROS_URL` and `CRON_SECRET`. Runs can be delayed; uses ~1,440 of the 2,000 free minutes/month on a private repo. |

Use **one** frequent scheduler (pg_cron *or* GitHub Actions); the dedupe log
makes overlaps harmless anyway.

---

## Install on iPhone

Web Push on iPhone requires **iOS/iPadOS 16.4 or later** and works **only for an
installed web app**, not in a Safari tab.

1. Deploy to Vercel (HTTPS is required) and sign in on the iPhone in **Safari**.
2. Tap **Share → Add to Home Screen**, then open MentorOS from the new icon.
3. Go to *Settings & Integrations → Enable notifications on this device* and tap
   **Allow**. iOS only asks after a tap inside the installed app.
4. Tap **Send test notification**. If it arrives, the device is subscribed.
5. To check scheduled reminders, temporarily set a reminder a few minutes ahead in
   *Settings → Notification schedule* and wait for your scheduler to run.

If notifications stop: iOS may drop the subscription after a reinstall or if the
app is removed; just enable them again. Subscriptions that the push service
reports as gone are removed automatically.

---

## Connect Claude (MCP)

MentorOS does **not** call Claude and needs **no Anthropic API key**. It is the
other way around: your Claude subscription (claude.ai, the Claude apps, Claude
Code, or Claude Duet, which uses your connectors) connects to MentorOS as a
**custom connector** over MCP.

1. In MentorOS, open *Talk to your mentor → How to connect* and **create a token**.
   Every scope is ticked there so Claude can keep MentorOS up to date; untick
   what you don't want. (*Settings* has the same form with only `read` ticked.) Tokens
   made before the conversation tools existed don't have the new scopes: create a new one. The token (`mos_…`) is shown once;
   only its SHA-256 hash is stored. You can revoke it at any time.
2. Add the connector:
   - **Claude (web/desktop/mobile):** *Settings → Connectors → Add custom connector*,
     URL `https://<your-app>/api/mcp`, and add the request header
     `Authorization: Bearer mos_…` if your plan's connector dialog offers custom
     headers. See Anthropic's docs:
     https://support.claude.com/en/articles/11175166-use-connectors-to-extend-claude-s-capabilities
     and https://claude.com/docs/connectors/building/authentication.
     MentorOS uses static bearer tokens, not OAuth. If your Claude client only
     supports OAuth for custom connectors, use Claude Code below or the context export.
   - **Claude Code:**
     ```powershell
     claude mcp add --transport http mentoros https://<your-app>/api/mcp --header "Authorization: Bearer mos_..."
     ```
3. **Claude Duet** (Anthropic's proactive personal agent, currently a research
   preview for Pro/Max: https://claude.com/blog/claude-duet) works through the
   same connectors, so once the connector is added, Duet can use these tools
   according to Anthropic's own availability and settings. MentorOS cannot invoke
   Duet itself.

4. **Start talking.** Paste "Get to know me" from the *Talk to your mentor* page. The
   connector also sends Claude instructions: interview naturally, never ask for
   self-ratings, never guess a level, save what matters and say what was saved.

**Tools** (each needs the listed scope):

| Tool | Scope | Effect |
|---|---|---|
| `get_assistant_context`, `get_profile`, `list_goals`, `list_resources`, `get_skill_assessments`, `get_daily_plan`, `list_tasks`, `get_roadmap`, `get_areas_to_improve` | `read` | Read your data. |
| `add_task`, `update_task` | `tasks:write` | Create or update tasks (no delete). |
| `record_learning_session` | `sessions:write` | Log a session (marked "via Claude"). |
| `propose_schedule_change` | `proposals:write` | Creates a **pending proposal**. Nothing changes until you approve it in the planner. |
| `import_calendar_events` | `calendar:write` | Mirror events Claude read from Google Calendar into MentorOS (upsert by id). Never writes to Google. |
| `record_mentor_assessment` | `assessments:write` | Store a test Claude ran or work it reviewed, labelled `claude_mentor`. Refused without notes on what was tested. |
| `record_profile_facts`, `update_profile_fact`, `update_profile` | `profile:write` | Remember what you say (*stated*) or showed (*observed*, needs evidence), correct or archive it, and update name, timezone and planning details. |
| `add_goal`, `update_goal` | `goals:write` | Add goals and record progress, with history. |
| `add_resources`, `update_resource` | `resources:write` | Fill the library and update progress. Duplicates are skipped. |
| `log_coding_attempt` | `practice:write` | Log a problem you worked on. Codeforces links are verified through the official API. |
| `record_checkin`, `record_review` | `checkins:write` | Save your check-in and reviews. Your own review text is not replaced without your agreement. |

There are no tools that delete data, send email, or change calendars.

**No connector?** *Talk to your mentor → Copy my context* (or `/api/export/context.md`)
gives you a Markdown summary to paste into any Claude conversation.

---

## Google Workspace

- **Calendar:** let Claude read your Google Calendar with Anthropic's own Google
  connector and call `import_calendar_events`, or export an `.ics` from Google
  Calendar (or your university timetable) and import it in the planner. Imported
  events are read-only mirrors.
- **Gmail / Drive:** used only through Claude's connectors, in Claude. MentorOS
  never reads or sends email.
- **Direct Google APIs** are *not implemented*. `src/lib/integrations/google.ts`
  defines the provider interface for a future OAuth integration (it would need a
  Google Cloud project, the OAuth consent screen and encrypted refresh tokens).
  The settings page states this plainly.

MentorOS never deletes calendar events or sends email. Changes Claude suggests
for your schedule arrive as proposals that you approve.

---

## Security model

- **Auth:** Supabase email + password; sessions are refreshed in `src/proxy.ts`;
  every personal page and server action requires the signed-in user.
- **Row-level security** on every table: owner-only `select/insert/update/delete`
  using `auth.uid()`. Composite foreign keys `(id, user_id)` make it impossible
  to link to another user's rows. The `anon` role has no table privileges.
- **Supabase secret key** is only read on the server (`server-only` modules) for
  token lookup, scheduled jobs and account deletion; queries made with it always
  filter by the token's user.
- **MCP tokens:** random 256-bit, hashed (SHA-256), scoped, expiring, revocable,
  compared in constant time. Invalid tokens get 401.
- **Cron endpoint:** constant-time bearer check against `CRON_SECRET`.
- **Validation:** zod on every server action and MCP tool; CSV/ICS/body size limits.
- **Headers:** `X-Content-Type-Options`, `X-Frame-Options: DENY`,
  `Referrer-Policy`, `Permissions-Policy`.
- **Privacy:** the activity log is voluntary. No keylogging, screenshots,
  browsing history, message access or app blocking. The service worker caches only
  the offline page.

Secrets live only in `.env.local` (git-ignored) and Vercel environment variables.

---

## Your data: export and delete

*Settings → Your data*:

- **Export everything** as JSON (`/api/export/all`), resources as CSV, assistant
  context as Markdown or JSON. Token hashes are never exported.
- **Delete all data** (type `DELETE`): removes every row you own, keeps the account.
- **Delete account** (type `DELETE MY ACCOUNT`, Supabase mode): deletes the auth
  user; the database cascades everything.

---

## Development

```powershell
npm run check
```

That runs `typecheck` (`next typegen && tsc`), `lint`, `test` and `build`.

```
src/
  app/(app)/        authenticated pages (dashboard, goals, planner, …) + server actions
  app/api/          mcp, cron/notifications, export
  lib/data/         Repo interface + Supabase and local-JSON implementations
  lib/skills/       catalog, quizzes, summaries, roadmap
  lib/resources/    CSV, list and document import, duplicate detection
  lib/improve.ts    areas that need improvement, from recorded results
  lib/mentor.ts     instructions for Claude and the ready-made messages
  lib/planner/      schedule generator
  lib/trainer/      problem URLs, Codeforces API, weakness analysis
  lib/mcp/          MCP server and tools
  lib/notifications schedule, Web Push, runner
supabase/migrations the schema (tables, RLS, triggers)
tests/              migration (PGlite), logic, MCP tests
```

Next.js 16 note: this project uses `proxy.ts` (not `middleware.ts`), async
`params`/`searchParams`, and the generated `PageProps` / `RouteContext` types.
See `AGENTS.md`.

---

## Limitations and next steps

- The quiz bank is small (5 questions per skill) and only demonstrates up to
  level 3; treat it as a check, not a certification. Higher levels come from
  assessments Claude records after testing you or reviewing your work, so they are
  only as good as that review.
- Document import reads text line by line. Scanned PDFs have no text, only the first
  40 pages of a PDF are read, and anything unusual needs a quick edit in the preview.
- Claude can only save to MentorOS once the app is deployed to an HTTPS address.
- The schedule generator is rule-based and deterministic; Claude can propose
  better schedules through `propose_schedule_change`.
- No direct Google OAuth yet (see above). LeetCode/AtCoder metadata is not
  fetched; you enter the title yourself.
- Demo mode is single-user and file-based; use Supabase for anything real.

Suggested next steps for you:

1. Create the Supabase project, run the migrations and the verification SQL, sign up, and disable sign-ups.
2. Deploy to Vercel with fresh VAPID keys and a `CRON_SECRET`.
3. Install on your iPhone, enable notifications, and send a test notification.
4. Set up pg_cron (or the GitHub Action) and confirm a scheduled reminder arrives.
5. Connect Claude from *Talk to your mentor* and start with "Get to know me". Goals,
   resources and your profile can all come from that conversation.
