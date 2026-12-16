import { beforeEach, describe, expect, it } from "vitest";
import { processSubmission } from "@/lib/submit";
import { submissionSchema, type Submission } from "@/lib/schema";
import { clearOwnerCache } from "@/lib/owners";
import { ASSOC } from "@/lib/hubspot";
import { makeFakeHubspot, OWNERS, CARRIERS } from "./fakeHubspot";

const NOW = new Date("2026-12-14T15:00:00Z"); // Monday

function sub(lines: any[], extra: Partial<Submission> = {}): Submission {
  return submissionSchema.parse({
    producerEmail: "producer@getcertain.ca",
    clientName: "ZZTEST - Jane Doe",
    clientEmail: "zztest.jane@example.com",
    clientCompany: "",
    lines,
    submittedAt: NOW.toISOString(),
    ...extra,
  });
}

const line = (lobKey: string, lobLabel: string, more: any = {}) => ({ lobKey, lobLabel, ownerChoice: "self", ...more });

async function run(s: Submission, fake = makeFakeHubspot({ owners: OWNERS })) {
  const res = await processSubmission(s, { api: fake.api, carriers: async () => CARRIERS, now: NOW, dedupeDays: 90 });
  return { res, fake };
}

beforeEach(() => clearOwnerCache());

describe("acceptance (logic level, fake HubSpot)", () => {
  it("1. one E&O line creates exactly one deal with the right pipeline, stage, owner, carrier, premium, X-date", async () => {
    const { res, fake } = await run(sub([line("EANDO", "Errors & Omissions", { carrier: "intact insurance", premium: 4200, exactDate: "2027-03-01" })]));
    expect(res.ok).toBe(true);
    const deals = fake.of("deals");
    expect(deals).toHaveLength(1);
    const p = deals[0].properties;
    expect(p).toMatchObject({
      pipeline: "862371082",
      dealstage: "1288761182",
      line_of_business: "EANDO",
      type_contact_: "Commercial",
      division: "Ai Insurance Organization",
      department: "Ai Insurance Organization",
      hubspot_owner_id: "111",
      insurance_company: "HAL",
      estimated_premium: "4200",
      expiry_date: "2027-03-01",
      cross_sell_status: "Assigned - Awaiting Pickup",
      referring_producer_email: "producer@getcertain.ca",
      quote_requested: "false",
      dealname: "ZZTEST - Jane Doe - Errors & Omissions - Cross-Sell",
    });
    // Deal Source is a HubSpot property sync from the contact, so the API must not write it.
    expect(p).not.toHaveProperty("deal_source");
    expect(fake.of("contacts")[0].properties.lead_source).toBe("Cross Sell - Producer Referral");
    // Associations are set in the create call, not afterwards.
    expect(deals[0].associations.map((a) => a.types[0].associationTypeId)).toContain(ASSOC.dealToContact);
  });

  it("Commercial Fleet maps to the C/AU internal value", async () => {
    const { fake } = await run(sub([line("C_AU", "Commercial Fleet")]));
    expect(fake.of("deals")[0].properties.line_of_business).toBe("C/AU");
    expect(fake.of("deals")[0].properties.type_contact_).toBe("Commercial");
  });

  it("2. Home + Personal Auto create two deals in the Personal pipeline, owned by Vivek, whoever logs them", async () => {
    const { res, fake } = await run(sub([
      line("HOME", "Home"),
      line("AUTO", "Personal Auto", { ownerChoice: "assign", assignedProducerEmail: "producer@getcertain.ca" }),
    ]));
    expect(res.ok).toBe(true);
    expect(fake.of("tasks")).toHaveLength(0);
    const deals = fake.of("deals");
    expect(deals).toHaveLength(2);
    for (const d of deals) {
      expect(d.properties).toMatchObject({ pipeline: "915489373", dealstage: "1395821479", hubspot_owner_id: "75464903" });
    }
    expect(deals.map((d) => d.properties.line_of_business)).toEqual(["HOME", "AUTO"]);
    for (const d of deals) {
      expect(d.properties).toMatchObject({
        type_contact_: "Personal",
        division: "Ai Insurance Organization",
        department: "Ai Insurance Organization",
      });
    }
    expect(deals[0].properties.referring_producer_email).toBe("producer@getcertain.ca");
  });

  it("Other lines stay tasks: default owner, due in 2 business days", async () => {
    const { fake } = await run(sub([line("OTHER", "Umbrella")]));
    const tasks = fake.of("tasks");
    expect(tasks).toHaveLength(1);
    expect(tasks[0].properties.hubspot_owner_id).toBe("665570164");
    expect(tasks[0].properties.hs_task_subject).toBe("Cross-sell follow-up: ZZTEST - Jane Doe - Umbrella");
    expect(tasks[0].properties.hs_timestamp!.slice(0, 10)).toBe("2026-12-16");
    expect(tasks[0].properties.hs_task_body).toContain("producer@getcertain.ca");
  });

  it("a team handoff assigns the chosen producer; someone off the team gets a warning", async () => {
    const { res, fake } = await run(sub([
      line("CGL", "Commercial General Liability", { ownerChoice: "assign", assignedProducerEmail: "doug@getcertain.ca" }),
      line("EANDO", "Errors & Omissions", { ownerChoice: "assign", assignedProducerEmail: "naresh@getcertain.ca" }),
    ]));
    const [cgl, eo] = fake.of("deals");
    expect(cgl.properties.hubspot_owner_id).toBe("1145590906");
    expect(res.lines[0].warnings).toHaveLength(0);
    expect(eo.properties.hubspot_owner_id).toBe("1769107851");
    expect(res.lines[1].warnings[0]).toMatch(/not on the Errors and Omissions team/);
  });

  it("Group Benefits is a task for Naresh until the Group and Life pipeline is configured", async () => {
    const { fake } = await run(sub([line("GLIF", "Group Benefits")]));
    expect(fake.of("tasks")[0].properties.hubspot_owner_id).toBe("1769107851");
    expect(fake.of("deals")).toHaveLength(0);
  });

  it("Group Benefits becomes a deal for Naresh once GLIF_PIPELINE_ID and GLIF_STAGE_ID are set", async () => {
    process.env.GLIF_PIPELINE_ID = "999";
    process.env.GLIF_STAGE_ID = "888";
    try {
      const { fake } = await run(sub([line("GLIF", "Group Benefits")]));
      expect(fake.of("tasks")).toHaveLength(0);
      expect(fake.of("deals")[0].properties).toMatchObject({ pipeline: "999", dealstage: "888", line_of_business: "GLIF", type_contact_: "Commercial", hubspot_owner_id: "1769107851" });
    } finally {
      delete process.env.GLIF_PIPELINE_ID;
      delete process.env.GLIF_STAGE_ID;
    }
  });

  it("3. an existing contact is reused, not duplicated", async () => {
    const fake = makeFakeHubspot({ owners: OWNERS });
    await fake.api.create("contacts", { email: "zztest.jane@example.com", firstname: "Jane" });
    const { res } = await run(sub([line("HOME", "Home")]), fake);
    expect(fake.of("contacts")).toHaveLength(1);
    expect(res.contact?.created).toBe(false);
    // An existing client's original Lead Source is never overwritten.
    expect(fake.of("contacts")[0].properties.lead_source).toBeUndefined();
  });

  it("4. a company is created and associated to the contact and every deal and task", async () => {
    const { res, fake } = await run(sub([line("CGL", "Commercial General Liability"), line("OTHER", "Umbrella")], { clientCompany: "ZZTEST - Acme Ltd" }));
    expect(fake.of("companies")).toHaveLength(1);
    const coId = res.company!.id;
    expect(fake.of("contacts")[0].associations.some((a) => a.to.id === coId)).toBe(true);
    expect(fake.of("deals")[0].associations.some((a) => a.to.id === coId && a.types[0].associationTypeId === ASSOC.dealToCompany)).toBe(true);
    expect(fake.of("tasks")[0].associations.some((a) => a.to.id === coId)).toBe(true);
    // Second run finds the same company.
    clearOwnerCache();
    const again = await processSubmission(sub([line("AUTO", "Personal Auto")], { clientCompany: "ZZTEST - Acme Ltd" }), { api: fake.api, carriers: async () => CARRIERS, now: NOW });
    expect(again.company?.created).toBe(false);
    expect(fake.of("companies")).toHaveLength(1);
  });

  it("5. an unresolvable assigned email completes the rest with a per-line warning", async () => {
    const { res, fake } = await run(sub([
      line("EANDO", "Errors & Omissions", { ownerChoice: "assign", assignedProducerEmail: "nobody@getcertain.ca" }),
      line("OTHER", "Umbrella"),
    ]));
    expect(res.ok).toBe(true);
    expect(fake.of("deals")[0].properties.hubspot_owner_id).toBeUndefined();
    expect(res.lines[0].warnings[0]).toMatch(/nobody@getcertain.ca/);
    expect(res.lines[1].warnings).toHaveLength(0);
    expect(fake.of("tasks")).toHaveLength(1);
  });

  it("6. same client and line twice in the window gives one deal and one task, plus duplicate notes", async () => {
    const fake = makeFakeHubspot({ owners: OWNERS });
    const s = sub([line("EANDO", "Errors & Omissions"), line("OTHER", "Umbrella")]);
    await run(s, fake);
    clearOwnerCache();
    const { res } = await run(s, fake);
    expect(fake.of("deals")).toHaveLength(1);
    expect(fake.of("tasks")).toHaveLength(1);
    expect(res.lines.map((l) => l.status)).toEqual(["duplicate", "duplicate"]);
    const dupNotes = fake.of("notes").filter((n) => n.properties.hs_note_body!.includes("Duplicate cross-sell submission"));
    expect(dupNotes).toHaveLength(2);
    expect(dupNotes[0].associations.some((a) => a.types[0].associationTypeId === ASSOC.noteToDeal)).toBe(true);
  });

  it("7. a summary note lands on the contact listing every line", async () => {
    const { res, fake } = await run(sub([line("EANDO", "Errors & Omissions"), line("GLIF", "Group Benefits")]));
    const summary = fake.of("notes").find((n) => n.properties.hs_note_body!.includes("Cross-sell intake"))!;
    expect(summary.associations.some((a) => a.to.id === res.contact!.id && a.types[0].associationTypeId === ASSOC.noteToContact)).toBe(true);
    expect(summary.properties.hs_note_body).toContain("Errors &amp; Omissions");
    expect(summary.properties.hs_note_body).toContain("Group Benefits");
  });

  it("8. exact date saves to expiry_date, month-only saves to renewal_month", async () => {
    const { fake } = await run(sub([
      line("EANDO", "Errors & Omissions", { exactDate: "2027-06-30" }),
      line("CGL", "Commercial General Liability", { renewalMonth: "Sep" }),
    ]));
    const [a, b] = fake.of("deals");
    expect(a.properties.expiry_date).toBe("2027-06-30");
    expect(a.properties.renewal_month).toBeUndefined();
    expect(b.properties.renewal_month).toBe("September");
    expect(b.properties.expiry_date).toBeUndefined();
  });

  it("unmatched carrier falls back to current_coverage_details with a warning", async () => {
    const { res, fake } = await run(sub([line("EANDO", "Errors & Omissions", { carrier: "Mom and Pop Mutual", notes: "Limit 1M" })]));
    const p = fake.of("deals")[0].properties;
    expect(p.insurance_company).toBeUndefined();
    expect(p.current_coverage_details).toContain("Mom and Pop Mutual");
    expect(p.current_coverage_details).toContain("Limit 1M");
    expect(res.lines[0].warnings.join(" ")).toMatch(/free text/);
  });

  it("one failing line does not block the others", async () => {
    const fake = makeFakeHubspot({ owners: OWNERS, failOn: (t, p) => (t === "deals" && p.line_of_business === "CGL" ? "Property values were not valid" : null) });
    const { res } = await run(sub([line("CGL", "Commercial General Liability"), line("EANDO", "Errors & Omissions")]), fake);
    expect(res.ok).toBe(false);
    expect(res.lines[0]).toMatchObject({ status: "error" });
    expect(res.lines[0].error).toMatch(/not valid/);
    expect(res.lines[1].status).toBe("created");
    expect(fake.of("notes")).toHaveLength(1);
  });
});
