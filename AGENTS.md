# Ai Insurance Organization: Cross-Sell Opportunity Intake

An internal tool that lets Ai Insurance Organization producers log every line of business and X-date for a lead or client in one pass. It writes deals, tasks and a summary note to HubSpot (portal 44545004).

## Source of truth
SPEC.md decides what to build. DECISIONS.md decides what's settled.
This file decides how to work. If anything else disagrees, these three win.
Protected files (never edit; propose changes in chat): SPEC.md, DECISIONS.md, public/logo-black.svg, public/logo-white.svg

## Run and test
- Install: `npm install`
- Dev: `npm run dev` (needs .env.local, see .env.example)
- Test: `npm test`
- Typecheck: `npm run typecheck`
- Build: `npm run build`
- End-to-end: live ZZTEST run against HubSpot, see README.md "Acceptance tests"

## How to work
- Read SPEC.md and DECISIONS.md before any task.
- One task per chat. Plan first; edit only after approval.
- Never invent requirements, questions, rules or data. If something is missing, ask.
- If a settled decision looks wrong, say so and stop. Don't work around it.
- Add to DECISIONS.md only when the owner states a decision. Mark replaced entries "Superseded by [date]". Never delete them.
- Verify every HubSpot property, pipeline, stage and owner against the live portal before building on it. IDs drift.
- Test in production HubSpot only with records named "ZZTEST - ..." and a disposable email. Delete them after.

## Architecture rules
- The submit payload shape in lib/schema.ts is a contract. Don't change it without a DECISIONS.md entry.
- The HubSpot private app token lives only in Vercel env vars. Read it only in files that import "server-only". Never send it to the browser, never return it in a response, never prefix it NEXT_PUBLIC_.
- Create deals with their contact and company associations in the same create call.
- One failing line must never block the others. Surface the real HubSpot error per line.
- LOB routing lives in lib/lobs.ts. Moving a line to deals is a config change (dealEligible plus dealRoute).

## Done means
- Every SPEC.md acceptance criterion passes, with command output shown.
- `npm test`, `npm run typecheck` and `npm run build` pass.
- The reviewer agent reports pass.
- The form works on a laptop and a tablet, by keyboard alone.

## Git
- Never commit or push to main. One branch per task, named [area]/[short-task].
- Open a pull request. Aaron Truax approves and merges. Agents never merge.
- Small commits. Messages say what changed and why.
- Never commit secrets, .env files or client data. Keep .gitignore current.

## Copy and brand rules (apply to Codex too)
- Company name is exactly "Ai Insurance Organization". Never "AI Insurance Organization". Never open with "At Ai Insurance Organization".
- No em dashes, no emojis, no ellipses, no headings ending in a colon.
- Banned words: ensure, crucial, vital, nestled, uncover, journey, embark, unleash, dive, world, delve, discover, plethora, whether, indulge, more than just, not just, unlock, unveil, look no further, world of, realm, elevate, whether you're, landscape, navigate, daunting, both style, tapestry, unique blend, blend, enhancing, game changer, stand out, stark, contrast.
- Colours come only from the CSS variables in app/globals.css. Navy buttons on light surfaces, Rose Volt only on Miller Darkest, never the reverse.
- Never draw or approximate a logo. Use the files in public/ (copied from the 2026 brand folder) or the hosted Black SVG.
- Short sentences, active voice, plain language. "Team", never "family".

## Skills (Claude only)
- When the task involves HTML, CSS or client-side JS, load modern-web-guidance first, if available.
- When the task changes layout or visual design, load anthropic-skills:ai-insurance-brand, then marketing-craft:ux-ui-design, if available.
- When the task touches UI copy, run marketing-craft:no-ai-slop as the final pass, if available.
- When the task builds reports or charts (Phase 2), load dataviz, if available.
Skills are Claude-only. Codex follows the written rules in this file.

## Never
- Never write to HubSpot records that aren't ZZTEST records during testing.
- Never create HubSpot properties, pipelines or workflows without Aaron's approval.
- Never store client data in the repo or in logs outside the submissions table.
