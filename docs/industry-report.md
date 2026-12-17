# Industry report add-on

Route: `/report` (staff only, same Google SSO as the intake form).

A producer picks an industry (HubSpot `industry_sector` list), an optional specialty and a province (Quebec is never offered). The server researches the industry with Claude (`claude-opus-5-5`) and web search, writes a structured report, and renders a branded PDF with the producer's name, title, phone and email. The producer reviews it, ticks an approval box, and attaches it to a HubSpot contact and/or deal as a note with the PDF.

## Flow
1. `POST /api/report/generate` checks the cache (industry + specialty + province, 30 days). On a miss it runs research (web search, up to 10 searches), then a second call turns the notes into a fixed JSON schema (structured outputs). Every source URL must have come back from the search, or it is dropped. A "reported" claim example without a surviving source is relabelled "illustrative" and its dollar figure removed.
2. Copy rules (banned words, dashes, company name, no Quebec) are checked. Mechanical fixes run first; if anything is left, one rewrite pass runs. Remaining flags show as a warning on the preview.
3. `POST /api/report/[id]/pdf` renders the PDF. The email on the PDF is always the signed-in producer's.
4. `POST /api/report/[id]/attach` requires `approved: true`, finds the contact by email (it does not create contacts) and/or checks the deal ID, uploads the PDF to HubSpot Files (private, folder `/industry-reports`) and creates a note associated to the contact and/or deal, owned by the producer.

## Data
Tables are created on first use: `industry_reports` (cached content) and `industry_report_shares` (every attach attempt, success or failure). Without `DATABASE_URL` the cache is in memory only.

## Setup
- `ANTHROPIC_API_KEY` in Vercel env vars (server only).
- HubSpot private app scopes, in addition to the intake scopes: `files`, `crm.objects.users.read`.
- Function duration: a fresh report runs as two calls to `/api/report/generate` (research, then writing). Each call has a 240s budget under the 300s function limit, and research notes are saved in `industry_report_drafts` between them. A fresh report takes 2 to 5 minutes.
- Producer phone comes from the HubSpot user record (`hs_main_phone`). Many users have none; the producer can type it on the form.

## Brand
Logos are the real 2026 White and Black SVG files, rasterized and embedded by `scripts/build-report-assets.mjs` (inputs in `lib/report/assets/`). Fonts are Roboto and Roboto Condensed (SIL OFL), embedded the same way. Re-run the script after replacing any asset.

## Tests
`tests/report.test.ts` covers the copy rules, cache key, source enforcement, attach validation and a full PDF render from `tests/fixtures/report-sample-gc-on.json` (real, sourced sample content for Ontario general contractors, researched 2026-12-14).
