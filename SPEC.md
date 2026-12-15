# Spec: Cross-Sell Opportunity Intake Tool

Source: Aaron Truax's project brief, 2026-12-14 (project thread "Build cross-sell opportunity intake tool"). Values marked "verified" were checked against HubSpot portal 44545004 on 2026-12-14.

## Goal
A producer logs every line of business a lead or client has in one pass. The brokerage captures X-dates across the whole account and creates cross-sell opportunities in HubSpot without re-entering data per line. Leadership (Don Miller) wants proactive X-date capture and proof of what HubSpot earns the business.

Success measure: X-dates captured and cross-sell deals created, by producer.

## Users and main flows
- Internal producers only, signed in with a getcertain.ca Google Workspace account.
- Used on a live call with a new lead (before they become an account) or a current client.
- Flow: enter client name, email, optional company. Tick each line they carry. Per line: carrier, premium, X-date (exact date or month), satisfaction, quote requested, owner (self or assign), notes. Submit. See per-line results with links to HubSpot.

## Submit payload (contract)
```json
{
  "producerEmail": "string, required",
  "clientName": "string, required",
  "clientEmail": "string, required",
  "clientCompany": "string, optional, blank for personal-only clients",
  "lines": [{
    "lobKey": "EANDO | CGL | C_AU | HOME | AUTO | GLIF | OTHER",
    "lobLabel": "string", "carrier": "string", "premium": "number or empty string",
    "exactDate": "YYYY-MM-DD or empty string", "renewalMonth": "Jan..Dec or empty string",
    "satisfaction": "Actively Looking | Open to a Quote | Happy - Logging Only | empty",
    "quoteRequested": "boolean", "ownerChoice": "self | assign",
    "assignedProducerEmail": "string, required if ownerChoice is assign", "notes": "string"
  }],
  "submittedAt": "ISO 8601 timestamp"
}
```

## Rules this touches
- Field mapping: lib/submit.ts. LOB rows, discovery questions and routing: lib/lobs.ts.
- Deals (EANDO, CGL, C_AU only): pipeline 862371082 "AI - Commercial New Business Pipeline", stage 1288761182 "New Inquiry" (verified). line_of_business values EANDO, CGL, C/AU (verified: Commercial Fleet is "C/AU", not "C_AU"). deal_source "Cross Sell - Producer Referral" (verified). cross_sell_status "Assigned - Awaiting Pickup". dealname `{clientName} - {lobLabel} - Cross-Sell`.
- renewal_month stores full month names (verified). The app maps Jan to January.
- insurance_company only when the carrier matches a live HubSpot option; otherwise free text in current_coverage_details.
- Tasks (HOME, AUTO, GLIF, OTHER): subject `Cross-sell follow-up: {clientName} - {lobLabel}`, due in 2 business days, body with carrier, premium, X-date, satisfaction, quote requested, notes, referring producer. Default owners: HOME and AUTO to Vivek Patel, GLIF to Naresh Vyas, OTHER to Aaron Truax, looked up live by name.
- Owners: resolve producer and assigned emails against HubSpot owners, cached per process. No match: leave the line unowned, return a per-line warning, finish the rest.
- Dedupe: open deal in the commercial pipeline with the same contact and line_of_business created in the last 90 days, or a task with the same contact and subject in the last 90 days. If found: no new record, add a note, return "duplicate".
- One note on the contact summarizing every line.
- Every submission attempt logged to Postgres (payload, per-line result, warnings).

## Acceptance criteria
1. Given a new client with one E&O line, when submitted, then exactly one deal exists in pipeline 862371082, stage 1288761182, with the right owner, carrier, premium and X-date.
2. Given Home and Personal Auto, when submitted, then two tasks and zero deals are created.
3. Given an existing contact email, when submitted, then the contact is reused, not duplicated.
4. Given a company name, when submitted, then the company is found or created and associated to the contact and every deal and task.
5. Given an unresolvable assigned-producer email, when submitted, then the rest completes and that line shows a clear warning.
6. Given the same client and line twice within 90 days, then one deal or task exists, plus a duplicate note.
7. Given any submission, then a note on the contact summarizes the whole submission.
8. Given an exact date, it saves to expiry_date. Given a month, it saves to renewal_month. Both work.
9. Given the API call fails, Copy as JSON still produces valid, complete JSON.
10. Browser dev tools (network, source, console) never reveal the HubSpot private app token.

## State scenarios
- Reload mid-entry keeps the draft (saved on the device in localStorage).
- A failed submit keeps every entry and offers Copy as JSON and a .json download.
- Double-click on submit sends once (button ignores clicks while sending).

## Out of scope (Phase 1)
- Commission or payout tracking (manual, reporting side, handled in HubSpot).
- Reporting dashboard and 60-day X-date outreach workflow (Phase 2).
- Personal lines as real deals in "AI - Personal New Business Pipeline" 915489373, stage 1395821479 "Cross-Sell Opportunity" (Phase 3).
- Industry report generator (separate thread, later phase).

## How to verify
- `npm test` runs the logic-level acceptance tests against a fake HubSpot (criteria 1 to 8, plus per-line failure isolation and token checks).
- Live: README.md "Acceptance tests" with ZZTEST records, then delete them.
