#!/usr/bin/env node
// One-time setup: creates the four cross-sell deal properties in HubSpot.
// Needs a private app token with crm.schemas.deals.write. Safe to re-run:
// properties that already exist are skipped, never changed.
//
//   HUBSPOT_PRIVATE_APP_TOKEN=pat-... node scripts/create-deal-properties.mjs
//   add --dry-run to print the plan without writing.

const token = process.env.HUBSPOT_PRIVATE_APP_TOKEN;
const dry = process.argv.includes("--dry-run");
if (!token && !dry) {
  console.error("Set HUBSPOT_PRIVATE_APP_TOKEN first.");
  process.exit(1);
}

const opts = (labels) => labels.map((l, i) => ({ label: l, value: l, displayOrder: i, hidden: false }));

export const PROPERTIES = [
  {
    name: "referring_producer_email",
    label: "Referring Producer Email",
    type: "string",
    fieldType: "text",
    groupName: "dealinformation",
    description: "Email of the producer who logged this cross-sell opportunity in the intake tool.",
  },
  {
    name: "cross_sell_status",
    label: "Cross-Sell Status",
    type: "enumeration",
    fieldType: "select",
    groupName: "dealinformation",
    description: "Where a cross-sell referral stands with the producer who picked it up.",
    options: opts(["Assigned - Awaiting Pickup", "Contacted - In Progress", "Returned to Referrer"]),
  },
  {
    name: "cross_sell_satisfaction",
    label: "Cross-Sell Satisfaction",
    type: "enumeration",
    fieldType: "select",
    groupName: "dealinformation",
    description: "How the client feels about their current coverage on this line.",
    options: opts(["Actively Looking", "Open to a Quote", "Happy - Logging Only"]),
  },
  {
    name: "quote_requested",
    label: "Quote Requested",
    type: "bool",
    fieldType: "booleancheckbox",
    groupName: "dealinformation",
    description: "The client asked for a quote on this line during the cross-sell conversation.",
    options: [
      { label: "Yes", value: "true", displayOrder: 0, hidden: false },
      { label: "No", value: "false", displayOrder: 1, hidden: false },
    ],
  },
];

async function hs(path, init = {}) {
  const res = await fetch("https://api.hubapi.com" + path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

for (const p of PROPERTIES) {
  if (dry) {
    console.log(`[dry run] would create deals.${p.name} (${p.type})`);
    continue;
  }
  const existing = await hs(`/crm/v3/properties/deals/${p.name}`);
  if (existing.status === 200) {
    console.log(`skip   deals.${p.name} already exists (${existing.body.type})`);
    continue;
  }
  const created = await hs(`/crm/v3/properties/deals`, { method: "POST", body: JSON.stringify(p) });
  if (created.status === 201 || created.status === 200) console.log(`create deals.${p.name}`);
  else {
    console.error(`FAILED deals.${p.name}: ${created.status} ${created.body.message ?? ""}`);
    process.exitCode = 1;
  }
}
