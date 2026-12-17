import { describe, expect, it, vi } from "vitest";
import { lobPlacement, matchExecutive, parseDefinition, requiredFiles, submissionFields, validate, visibleNames } from "@/lib/service/form";
import { HubSpotError, type CrmRecord, type HubSpotApi } from "@/lib/hubspot";
import { serviceFormDef } from "./fixtures/service-form-def";

vi.mock("server-only", () => ({}));
const { prefill, listTickets, executiveFor } = await import("@/lib/service/records");

const form = parseDefinition(serviceFormDef);

const base = {
  firstname: "ZZTEST",
  lastname: "Client",
  email: "zztest@example.com",
  phone: "4165550100",
  additional_ticket_details: "Add a driver.",
  policy_number: "P-1",
  policy_type: "Personal",
  line_of_business_personal: "AUTO",
  insurance_company: "HAL",
  account_executive: "PATP",
  account_representative: "RILR",
};

describe("service form definition", () => {
  it("reads fields, hidden values, options and rules", () => {
    expect(form.title).toBe("Producer Service Request");
    expect(form.fields.map((f) => f.name)).toContain("ticket_type_policy_change");
    const hidden = form.fields.filter((f) => f.type === "hidden").map((f) => [f.name, f.fixed[0]]);
    expect(hidden).toContainEqual(["source_form_type", "Internal Form"]);
    expect(form.rules["101"].groups[0][0]).toEqual({ field: "request_type", operator: "isAnyOf", values: ["Policy Change"] });
  });

  it("refuses a definition with no fields", () => {
    expect(() => parseDefinition({ form: { modules: [] } })).toThrow();
    expect(() => parseDefinition(null)).toThrow();
  });

  it("shows conditional fields only when their rule passes", () => {
    const none = visibleNames(form, {});
    expect(none.has("ticket_type_policy_change")).toBe(false);
    expect(none.has("effective_date_of_change_endorsements")).toBe(false);
    const pc = visibleNames(form, { request_type: "Policy Change" });
    expect(pc.has("ticket_type_policy_change")).toBe(true);
    expect(pc.has("effective_date_of_change_endorsements")).toBe(true);
    expect(visibleNames(form, { policy_type: "Commercial" }).has("company_name")).toBe(true);
    expect(visibleNames(form, { policy_type: "Personal" }).has("company_name")).toBe(false);
  });

  it("follows chained rules and ignores answers to hidden fields", () => {
    const chained = { request_type: "Billing Issue", ticket_type_billing_issue: "Endorsement – Change of Withdrawal Date" };
    expect(visibleNames(form, chained).has("effective_date_of_change_endorsements")).toBe(true);
    // Switching away from Billing hides the billing type, so its answer no longer opens the date.
    expect(visibleNames(form, { ...chained, request_type: "Renewal Request" }).has("effective_date_of_change_endorsements")).toBe(false);
  });

  it("validates only shown fields", () => {
    expect(validate(form, { ...base, request_type: "Renewal Request" })).toEqual({});
    const errs = validate(form, { ...base, request_type: "Policy Change" });
    expect(Object.keys(errs).sort()).toEqual(["effective_date_of_change_endorsements", "ticket_type_policy_change"]);
    expect(validate(form, { ...base, request_type: "Renewal Request", email: "nope" }).email).toBeTruthy();
    expect(validate(form, { ...base, request_type: "Renewal Request", insurance_company: "MADEUP" }).insurance_company).toBeTruthy();
  });

  it("sends shown answers plus fixed hidden values, never stale or unknown keys", () => {
    const fields = submissionFields(form, {
      ...base,
      request_type: "Renewal Request",
      ticket_type_policy_change: "Endorsement – Add or Remove Driver",
      line_of_business_commercial: "CGL",
      sneaky: "x",
    });
    const names = fields.map((f) => f.name);
    expect(names).not.toContain("ticket_type_policy_change");
    expect(names).not.toContain("line_of_business_commercial");
    expect(names).not.toContain("sneaky");
    expect(fields).toContainEqual({ objectTypeId: "0-5", name: "source_form_type", value: "Internal Form" });
    expect(fields).toContainEqual({ objectTypeId: "0-1", name: "email", value: "zztest@example.com" });
    expect(fields).toContainEqual({ objectTypeId: "0-5", name: "division", value: "Ai Insurance Organization" });
  });

  it("flags a required upload the app can't send", () => {
    expect(requiredFiles(form, { request_type: "Cancellation" }).map((f) => f.name)).toEqual(["file_upload_lpv"]);
    expect(requiredFiles(form, { request_type: "Other" })).toEqual([]);
  });

  it("matches the account executive by name, only when unambiguous", () => {
    const ae = form.fields.find((f) => f.name === "account_executive")!.options;
    expect(matchExecutive(ae, "Pat", "Producer")).toBe("PATP");
    expect(matchExecutive(ae, "Sam", "Sample")).toBe(""); // Sam and Samantha both fit
    expect(matchExecutive(ae, "", "Producer")).toBe("");
    expect(executiveFor(form, "Pat", "Producer")).toBe("PATP");
  });

  it("places a line of business code under its policy type", () => {
    expect(lobPlacement(form, "CGL")).toEqual({ policyType: "Commercial", field: "line_of_business_commercial" });
    expect(lobPlacement(form, "HOME")).toEqual({ policyType: "Personal", field: "line_of_business_personal" });
    expect(lobPlacement(form, "NOPE")).toBeNull();
  });
});

function api(records: Record<string, { id: string; properties: Record<string, string> }>, search: HubSpotApi["search"] = async () => ({ total: 0, results: [] })): HubSpotApi {
  return {
    search,
    create: async () => { throw new Error("no writes"); },
    listOwners: async () => [],
    getPropertyOptions: async () => [],
    get: async (type, id) => {
      const r = records[`${type}/${id}`];
      if (!r) throw new HubSpotError("not found", 404);
      return r;
    },
  };
}

describe("prefill", () => {
  const contact = { id: "11", properties: { firstname: "ZZTEST", lastname: "Client", email: "zz@example.com", phone: "", mobilephone: "4165550100", company: "ZZTEST Co", hubspot_owner_id: "7" } };
  const deal = { id: "22", properties: { dealname: "ZZTEST - CGL", policy_number_: "PN-9", line_of_business: "CGL", insurance_company: "HAL", hubspot_owner_id: "7" } };

  it("fills client answers from the producer's own contact", async () => {
    const p = await prefill(api({ "contacts/11": contact }), form, "7", { contact: "11" });
    expect(p.values).toMatchObject({ firstname: "ZZTEST", email: "zz@example.com", phone: "4165550100", company_name: "ZZTEST Co" });
    expect(p.source).toEqual({ kind: "contact", id: "11", name: "ZZTEST Client" });
  });

  it("refuses someone else's contact", async () => {
    const p = await prefill(api({ "contacts/11": contact }), form, "8", { contact: "11" });
    expect(p.values).toEqual({});
    expect(p.note).toMatch(/isn't yours/);
  });

  it("fills policy answers and the client from a deal", async () => {
    const search = vi.fn(async () => ({ total: 1, results: [contact] }));
    const p = await prefill(api({ "deals/22": deal }, search), form, "7", { deal: "22" });
    expect(p.values).toMatchObject({ policy_number: "PN-9", policy_type: "Commercial", line_of_business_commercial: "CGL", insurance_company: "HAL", email: "zz@example.com" });
    expect(p.source?.kind).toBe("deal");
    expect((search.mock.calls[0] as unknown[])[0]).toBe("contacts");
  });

  it("ignores non-numeric IDs and missing records", async () => {
    expect((await prefill(api({}), form, "7", { contact: "abc" })).source).toBeNull();
    expect((await prefill(api({}), form, "7", { contact: "99" })).note).toMatch(/wasn't found/);
  });
});

describe("listTickets", () => {
  it("filters by account executive and maps stages", async () => {
    const search = vi.fn(async (): Promise<{ total: number; results: CrmRecord[] }> => ({
      total: 2,
      results: [
        { id: "1", properties: { subject: "ZZTEST - Auto", hs_pipeline_stage: "2", request_type: "Policy Change", createdate: "2026-12-10T00:00:00Z" } },
        { id: "2", properties: { subject: "", hs_pipeline_stage: "1311279980", request_type: "Document Required" } },
      ],
    }));
    const t = await listTickets(api({}, search), "PATP");
    const body = (search.mock.calls[0] as unknown[])[1] as { filterGroups: { filters: { propertyName: string; value: string }[] }[] };
    expect(body.filterGroups[0].filters[0]).toMatchObject({ propertyName: "account_executive", value: "PATP" });
    expect(t.rows[0]).toMatchObject({ stage: "Waiting on client", open: true });
    expect(t.rows[1]).toMatchObject({ subject: "Ticket 2", open: false });
  });

  it("explains a missing tickets scope", async () => {
    const t = await listTickets(api({}, async () => { throw new HubSpotError("forbidden", 403); }), "PATP");
    expect(t.needsScope).toBe(true);
    expect(t.error).toMatch(/tickets/);
  });

  it("returns nothing without a code", async () => {
    expect((await listTickets(api({}), "")).rows).toEqual([]);
  });
});

describe("submitServiceForm", () => {
  it("posts to the Producer Form with skipValidation and returns HubSpot's error text", async () => {
    const { submitServiceForm } = await import("@/lib/service/hubspot-form");
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      void init;
      return new Response(JSON.stringify({ errors: [{ message: "Required field 'email' is missing" }] }), { status: 400 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const r = await submitServiceForm([{ objectTypeId: "0-1", name: "firstname", value: "ZZTEST" }], { pageUri: "https://x/service", pageName: "p" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/submissions/v3/integration/submit/44545004/f7f7a2a5-7174-49aa-8142-22814d87599e");
    expect(JSON.parse(String(init.body)).skipValidation).toBe(true);
    expect(r).toEqual({ ok: false, error: "HubSpot 400: Required field 'email' is missing" });
    vi.unstubAllGlobals();
  });
});
