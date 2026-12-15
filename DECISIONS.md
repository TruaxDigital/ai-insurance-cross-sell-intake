# Decisions

Newest first. Each entry: date, decision, approved by, replaces.
Never delete an entry. Mark replaced ones "Superseded by [date]".

## 2026-12-14 Tool serves new leads as well as current clients
- Decision: The intake form is used before a lead becomes an account, as well as for existing clients. Copy and flow fit both.
- Approved by: Aaron Truax
- Source: project chat, 2026-12-14
- Replaces: none

## 2026-12-14 Access is Google Workspace SSO on getcertain.ca
- Decision: Staff sign in with Google, restricted to verified getcertain.ca accounts. Producer email comes from the session.
- Approved by: Aaron Truax (decision card)
- Source: project thread, 2026-12-14
- Replaces: none

## 2026-12-14 Phase 1 defaults
- Decision: Unresolved producer email leaves the line unowned with a warning (no fallback owner). Dedupe window is 90 days. A carrier that doesn't match the HubSpot list saves as free text and never blocks submit. Commission stays out of this tool. Repo and Vercel project are named ai-insurance-cross-sell-intake. "Other" tasks default to Aaron Truax.
- Approved by: Aaron Truax (proposed defaults, no objection)
- Source: project thread, 2026-12-14
- Replaces: none

## 2026-12-14 Spec IDs checked against the live portal
- Decision: Commercial Fleet's line_of_business value is "C/AU". renewal_month uses full month names. Pipeline 862371082 and stage 1288761182 confirmed.
- Approved by: verified via HubSpot connector, recorded for Aaron Truax
- Source: HubSpot portal 44545004, 2026-12-14
- Replaces: the "C_AU" value assumed in the brief

## 2026-12-14 Phase 4 idea logged, not built
- Decision: A Claude-generated industry report PDF for prospects is a later phase, built in its own namespace (app/report, app/api/report, lib/report).
- Approved by: Aaron Truax
- Source: project chat, 2026-12-14
- Replaces: none
