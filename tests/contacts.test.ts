import { describe, expect, it, vi } from "vitest";
import type { HubSpotApi } from "@/lib/hubspot";
import { recentContacts, searchContacts, toHit } from "@/lib/contacts/search";

const api = (results: { id: string; properties: Record<string, string | null> }[]) => {
  const search = vi.fn(async (_type: string, _body: unknown) => ({ total: results.length, results }));
  return { api: { search } as unknown as HubSpotApi, search };
};

describe("contact lookup", () => {
  it("maps a contact and drops ones without an email", () => {
    expect(toHit({ id: "1", properties: { firstname: "Ann", lastname: "Lee", email: "ann@acme.ca", company: "Acme" } })).toEqual({ id: "1", name: "Ann Lee", email: "ann@acme.ca", company: "Acme" });
    expect(toHit({ id: "2", properties: { firstname: "No", email: "" } })).toBeNull();
    expect(toHit({ id: "3", properties: { email: "x@y.ca" } })?.name).toBe("x@y.ca");
  });

  it("skips HubSpot for queries under 2 characters or no owner", async () => {
    const { api: a, search } = api([]);
    expect(await searchContacts(a, " a ", "42")).toEqual([]);
    expect(await searchContacts(a, "ann", "")).toEqual([]);
    expect(search).not.toHaveBeenCalled();
  });

  it("searches only the producer's own contacts that have an email", async () => {
    const { api: a, search } = api([{ id: "1", properties: { firstname: "Ann", email: "ann@acme.ca" } }]);
    const out = await searchContacts(a, "ann", "42");
    expect(out).toHaveLength(1);
    expect(search.mock.calls[0][1]).toMatchObject({
      query: "ann",
      filterGroups: [{ filters: [{ propertyName: "hubspot_owner_id", operator: "EQ", value: "42" }, { propertyName: "email", operator: "HAS_PROPERTY" }] }],
    });
  });

  it("lists the producer's recent contacts newest first", async () => {
    const { api: a, search } = api([]);
    await recentContacts(a, "42");
    expect(search.mock.calls[0][1]).toMatchObject({
      filterGroups: [{ filters: [{ propertyName: "hubspot_owner_id", operator: "EQ", value: "42" }, { propertyName: "email", operator: "HAS_PROPERTY" }] }],
      sorts: [{ propertyName: "lastmodifieddate", direction: "DESCENDING" }],
    });
  });
});
