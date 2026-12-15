# Cross-Sell Opportunity Intake

Internal tool for Ai Insurance Organization producers. Log every line a lead or client carries, with X-dates, in one pass. Commercial lines (E&O, CGL, Commercial Fleet) become deals in the Commercial New Business pipeline. Home, Personal Auto, Group Benefits and Other become follow-up tasks. A summary note lands on the contact.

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
| crm.objects.owners.read | Producer email to owner ID |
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

Optional: `DEDUPE_WINDOW_DAYS`, `TASK_OWNER_HOME_AUTO`, `TASK_OWNER_GLIF`, `TASK_OWNER_OTHER` (owner full names), `FALLBACK_OWNER_EMAIL` (blank = leave unowned).

## Acceptance tests (live, ZZTEST only)
Use client names starting "ZZTEST - " and a disposable email. After the run, delete the ZZTEST contact, company, deals, tasks and notes in HubSpot.

| # | Do this | Expect |
|---|---|---|
| 1 | New client, E&O only, carrier "Intact Insurance", premium, exact date | 1 deal, pipeline AI - Commercial New Business, stage New Inquiry, owner = you, Insurance Company = Intact |
| 2 | Home + Personal Auto | 2 tasks (Vivek Patel), 0 deals |
| 3 | Resubmit with the same client email, a different line | Same contact reused |
| 4 | Add company "ZZTEST - Acme" | Company linked to contact, deal and tasks |
| 5 | Assign a line to `nobody@getcertain.ca` | Rest saves, that line shows a warning |
| 6 | Repeat test 1 exactly | "Already exists", duplicate note on the deal |
| 7 | Any submit | Summary note on the contact |
| 8 | One line exact date, one line month only | expiry_date and renewal_month set |
| 9 | Unset the token in a preview, submit, Copy as JSON | Valid JSON with every field |
| 10 | Dev tools: network, source, console | No token anywhere |

`npm test` covers 1 to 8 at the logic level against a fake HubSpot.

## Phasing
- Phase 2: `submissions` table already records X-dates, deals and tasks per producer for a report. Add a HubSpot workflow for outreach about 60 days before each X-date, plus a midyear check-in.
- Phase 3: to make Home and Auto real deals, set `dealEligible: true` and a `dealRoute` of pipeline 915489373, stage 1395821479 ("Cross-Sell Opportunity") in `lib/lobs.ts`, and add that pipeline's closed stages to the dedupe filter.
