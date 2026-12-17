# Cross-Sell Opportunity Intake

Internal tool for Ai Insurance Organization producers. Log every line a lead or client carries, with X-dates, in one pass. Routing:

| Line | Becomes | Owner |
|---|---|---|
| E&O, CGL, Commercial Fleet | Deal, AI - Commercial New Business, New Inquiry | The producer, or a producer picked from that line's HubSpot Team |
| Home, Personal Auto | Deal, AI - Personal New Business, Cross-Sell Opportunity | Vivek Patel (`OWNER_PERSONAL_LINES`) |
| Group Benefits | Deal in the Group and Life pipeline once `GLIF_PIPELINE_ID` and `GLIF_STAGE_ID` are set, a task until then | Naresh Vyas (`OWNER_GROUP_LIFE`) |
| Other | Follow-up task | Aaron Truax (`TASK_OWNER_OTHER`), or a producer picked from any LOB team |

Handoffs use HubSpot Teams named "LOB - ..." (list in `lib/roster.ts`, from the 2027 team roster sheet). Until a team exists in HubSpot, the roster in that file is the fallback. A summary note lands on the contact.

Rules for working in this repo: AGENTS.md. What to build: SPEC.md. What's settled: DECISIONS.md.

## Stack
- Next.js 16 (App Router) on Vercel. Front end plus Node serverless routes.
- HubSpot REST API with a private app token, server side only (`lib/hubspot.ts`).
- Google Workspace SSO via next-auth v4, locked to getcertain.ca.
- Postgres submission log (Neon via the Vercel Marketplace). `lib/db.ts` creates the table on first use.

## One-time setup (owner steps)

### 1. HubSpot private app
HubSpot > Settings > Integrations > Private Apps > Create. Name it "Cross-Sell Intake". Scopes:

| Scope | Why |
|---|---|
| crm.objects.contacts.read / write | Find or create the contact. Notes and tasks on the contact also ride on this scope. |
| crm.objects.companies.read / write | Find or create the company |
| crm.objects.deals.read / write | Dedupe and create deals |
| crm.objects.owners.read | Producer email to owner ID, and each owner's HubSpot Teams |
| settings.users.teams.read (optional) | Team membership if the owners API does not return teams |
| crm.schemas.deals.read | Live carrier list (insurance_company options) |
| crm.objects.tasks.read (if listed) | Task dedupe search |
| crm.schemas.deals.write | Only for the one-time property script below. Remove after. |
| crm.objects.users.read | Industry report add-on: producer name and contact details on the PDF |
| files | Industry report add-on: attaches the PDF to a note |

HubSpot's scope names shift. If the task or note create returns a 403 that names a missing scope, add that exact scope. Copy the token. It goes only into Vercel.

### 2. Create the four new deal properties
Either run the script once (needs `crm.schemas.deals.write`):

```
HUBSPOT_PRIVATE_APP_TOKEN=pat-... npm run setup:properties
```

Or have a HubSpot admin create them by hand (Deal properties, group "Deal information"):

| Label | Internal name | Type | Options (label = internal value) |
|---|---|---|---|
| Referring Producer Email | referring_producer_email | Single-line text | |
| Cross-Sell Status | cross_sell_status | Dropdown select | Assigned - Awaiting Pickup; Contacted - In Progress; Returned to Referrer |
| Cross-Sell Satisfaction | cross_sell_satisfaction | Dropdown select | Actively Looking; Open to a Quote; Happy - Logging Only |
| Quote Requested | quote_requested | Single checkbox | |

Deals fail with a HubSpot "property does not exist" error until these exist.

### 3. Google OAuth client
Google Cloud Console, in the getcertain.ca Workspace org: APIs & Services > OAuth consent screen > User type **Internal**. Then Credentials > Create OAuth client ID > Web application.
- Authorized JavaScript origin: `https://<your-vercel-domain>`
- Authorized redirect URI: `https://<your-vercel-domain>/api/auth/callback/google`

### 4. Database
Vercel project > Storage > Create > Neon (Postgres). Connect it to this project. It sets `DATABASE_URL`.

### 5. Vercel environment variables
| Key | Value |
|---|---|
| HUBSPOT_PRIVATE_APP_TOKEN | from step 1 (mark Sensitive) |
| GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET | from step 3 (secret marked Sensitive) |
| NEXTAUTH_SECRET | output of `openssl rand -base64 32` (Sensitive) |
| NEXTAUTH_URL | `https://<your-vercel-domain>` |
| ALLOWED_EMAIL_DOMAIN | getcertain.ca |
| DATABASE_URL | set by step 4 |

Optional: `DEDUPE_WINDOW_DAYS`, `OWNER_PERSONAL_LINES`, `OWNER_GROUP_LIFE`, `TASK_OWNER_OTHER` (owner full names), `GLIF_PIPELINE_ID`, `GLIF_STAGE_ID`, `GLIF_CLOSED_STAGES` (comma separated), `FALLBACK_OWNER_EMAIL` (blank = leave unowned).

### 6. My Book (scorecard and Today list)
| Key | Value |
|---|---|
| BOOK_ADMIN_EMAILS | Comma-separated staff who load targets and can view every producer's book (Roberta, Don, Aaron) |
| CRON_SECRET | Any long random string (Sensitive). Vercel Cron sends it to `/api/book/sync` |
| STALE_DEAL_DAYS | Optional, default 30 |
| LEAD_RESPONSE_HOURS | Optional, default 24 |

`vercel.json` runs `/api/book/sync` daily at 09:00 UTC (4 AM Toronto in winter, 5 AM in summer). It rebuilds the cache for every producer with a targets row. Pages also rebuild a cache older than 26 hours, and the Refresh button rebuilds on demand (once per 5 minutes).

Targets: an admin opens `/book/targets` and uploads a CSV, one row per producer per month:

```
owner_email,month,gwp,new_business,new_policies,leads
producer@getcertain.ca,2027-01,10000,5000,3,10
```

Plan figures live only in Neon (`book_targets`). Never commit them.

### 7. Scout chat
`/buddy` uses `ANTHROPIC_API_KEY`. Claude Haiku 5.5 answers by default; the Deep analysis switch uses Claude Sonnet 5.5. Optional caps: `BUDDY_DAILY_LIMIT` (default 40 messages a day per producer) and `BUDDY_DEEP_DAILY_LIMIT` (default 5). Neon table `buddy_usage` stores counts and token totals only, never chat text.

Scout's lookups are read-only and always filter on the signed-in producer's HubSpot owner ID: scorecard, Today list, deal search, X-dates, contact search, contact history (with the last 5 notes).

## Install the portal as an app

The portal is an installable web app (PWA). Same URL, same Google sign-in, no app store and nothing to update by hand. Every deploy reaches the installed app on its next launch.

- Chrome or Edge on Windows or Mac: open the portal, then click **Install app** at the bottom of the sidebar (or the install icon in the address bar). It gets its own window, a taskbar or dock icon, and right-click shortcuts to New intake, My book, Service desk and Ask Scout.
- Safari on Mac (macOS Sonoma or later): File, then Add to Dock.
- iPad or iPhone: Share, then Add to Home Screen.

Install from the final domain (portal.getcertain.ca). An app installed from another address stays tied to that address.

What the service worker does (`public/sw.js`): it caches the hashed build files and icons so the app opens fast, and shows `public/offline.html` when there is no connection. Pages and every `/api/*` call always go to the network, so no client data is stored on the device.

## Acceptance tests (live, ZZTEST only)
Use client names starting "ZZTEST - " and a disposable email. After the run, delete the ZZTEST contact, company, deals, tasks and notes in HubSpot.

| # | Do this | Expect |
|---|---|---|
| 1 | New client, E&O only, carrier "Intact Insurance", premium, exact date | 1 deal, pipeline AI - Commercial New Business, stage New Inquiry, owner = you, Insurance Company = Intact |
| 2 | Home + Personal Auto | 2 deals in AI - Personal New Business, Cross-Sell Opportunity, owner Vivek Patel |
| 3 | Resubmit with the same client email, a different line | Same contact reused |
| 4 | Add company "ZZTEST - Acme" | Company linked to contact, deals and tasks |
| 5 | Hand a CGL line to a producer on the General Liability team | Deal owned by that producer |
| 6 | Repeat test 1 exactly | "Already exists", duplicate note on the deal |
| 7 | Any submit | Summary note on the contact |
| 8 | One line exact date, one line month only | expiry_date and renewal_month set |
| 9 | Unset the token in a preview, submit, Copy as JSON | Valid JSON with every field |
| 10 | Dev tools: network, source, console | No token anywhere |

`npm test` covers 1 to 8 at the logic level against a fake HubSpot.

## Phasing
- My Book (broker assistant Phase A) shipped 2026-12-15: `/book` scorecard and Today list, `/book/targets` for admins. Read-only, no AI.
- Scout chat (Phase A follow-on) at `/buddy`: read-only HubSpot lookups, Haiku by default, daily caps.
- Phase 2: `submissions` table already records X-dates, deals and tasks per producer for a report. Add a HubSpot workflow for outreach about 60 days before each X-date, plus a midyear check-in.
- Phase 3 (personal lines as deals) shipped 2026-12-15.
