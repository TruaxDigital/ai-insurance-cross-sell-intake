import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseDefinition } from "@/lib/service/form";
import { serviceFormDef } from "./fixtures/service-form-def";

const session = vi.fn();
const submit = vi.fn();
const resolveOwner = vi.fn();
const form = parseDefinition(serviceFormDef);

vi.mock("@/lib/auth", () => ({ getStaffSession: () => session() }));
vi.mock("@/lib/hubspot", () => ({ hubspot: {} }));
vi.mock("@/lib/book/service", () => ({ resolveOwner: (e: string) => resolveOwner(e) }));
vi.mock("@/lib/service/hubspot-form", () => ({
  loadServiceForm: async () => form,
  submitServiceForm: (...a: unknown[]) => submit(...a),
}));
vi.mock("@/lib/service/records", () => ({ prefill: async () => ({ values: { email: "zz@example.com" }, source: null }) }));

const { GET, POST } = await import("@/app/api/service/route");
const post = (body: unknown) => new Request("https://app.test/api/service", { method: "POST", body: JSON.stringify(body) });

const good = {
  firstname: "ZZTEST", lastname: "Client", email: "zztest@example.com", phone: "4165550100",
  request_type: "Renewal Request", additional_ticket_details: "Renewal call", policy_number: "P-1",
  policy_type: "Personal", line_of_business_personal: "AUTO", insurance_company: "HAL",
  account_executive: "PATP", account_representative: "RILR",
};

describe("/api/service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.mockResolvedValue({ user: { email: "p@getcertain.ca" } });
    resolveOwner.mockResolvedValue({ id: "7" });
    submit.mockResolvedValue({ ok: true });
  });

  it("refuses without a staff session, uncached", async () => {
    session.mockResolvedValue(null);
    for (const res of [await GET(new Request("https://app.test/api/service?contact=1")), await POST(post({ values: good }))]) {
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    }
    expect(submit).not.toHaveBeenCalled();
  });

  it("returns field errors and sends nothing when answers are missing", async () => {
    const res = await POST(post({ values: { ...good, request_type: "Policy Change" } }));
    expect(res.status).toBe(422);
    const d = await res.json();
    expect(Object.keys(d.fieldErrors)).toContain("ticket_type_policy_change");
    expect(submit).not.toHaveBeenCalled();
  });

  it("submits the HubSpot form with the producer form marker", async () => {
    const res = await POST(post({ values: good }));
    expect(res.status).toBe(200);
    const [fields, ctx] = submit.mock.calls[0] as [{ name: string; value: string }[], { pageUri: string }];
    expect(fields).toContainEqual({ objectTypeId: "0-5", name: "source_form_type", value: "Internal Form" });
    expect(ctx.pageUri).toBe("https://app.test/service");
  });

  it("passes HubSpot's own error back", async () => {
    submit.mockResolvedValue({ ok: false, error: "HubSpot 400: INVALID_EMAIL" });
    const res = await POST(post({ values: good }));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("HubSpot 400: INVALID_EMAIL");
  });

  it("prefills from a record ID", async () => {
    const res = await GET(new Request("https://app.test/api/service?contact=11"));
    expect((await res.json()).values.email).toBe("zz@example.com");
  });
});
