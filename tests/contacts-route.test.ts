import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.fn();
const searchContacts = vi.fn();
const recentContacts = vi.fn();
const resolveOwner = vi.fn();

vi.mock("@/lib/auth", () => ({ getStaffSession: () => session() }));
vi.mock("@/lib/hubspot", () => ({ hubspot: {} }));
vi.mock("@/lib/book/service", () => ({ resolveOwner: (e: string) => resolveOwner(e) }));
vi.mock("@/lib/contacts/search", () => ({
  MIN_QUERY: 2,
  MAX_QUERY: 100,
  searchContacts: (...a: unknown[]) => searchContacts(...a),
  recentContacts: (...a: unknown[]) => recentContacts(...a),
}));

const { GET, POST } = await import("@/app/api/contacts/route");
const post = (body: unknown) => new Request("http://x/api/contacts", { method: "POST", body: JSON.stringify(body) });

describe("/api/contacts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.mockResolvedValue({ user: { email: "p@getcertain.ca" } });
  });

  it("refuses without a staff session, uncached", async () => {
    session.mockResolvedValue(null);
    for (const res of [await GET(), await POST(post({ q: "ann" }))]) {
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it("searches the producer's own contacts from the POST body", async () => {
    resolveOwner.mockResolvedValue({ id: "42" });
    searchContacts.mockResolvedValue([{ id: "1" }]);
    const res = await POST(post({ q: "  ann " }));
    expect(resolveOwner).toHaveBeenCalledWith("p@getcertain.ca");
    expect(searchContacts.mock.calls[0][1]).toBe("ann");
    expect(searchContacts.mock.calls[0][2]).toBe("42");
    expect(await res.json()).toEqual({ mode: "search", contacts: [{ id: "1" }] });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("skips HubSpot for short or missing terms", async () => {
    await POST(post({ q: "a" }));
    await POST(post({}));
    expect(searchContacts).not.toHaveBeenCalled();
  });

  it("returns nothing for someone who isn't a HubSpot owner", async () => {
    resolveOwner.mockResolvedValue(null);
    expect((await (await POST(post({ q: "ann" }))).json()).contacts).toEqual([]);
    expect(searchContacts).not.toHaveBeenCalled();
  });

  it("returns an empty list when HubSpot fails", async () => {
    resolveOwner.mockResolvedValue({ id: "42" });
    searchContacts.mockRejectedValue(new Error("boom"));
    expect(await (await POST(post({ q: "ann" }))).json()).toEqual({ mode: "search", contacts: [], unavailable: true });
    resolveOwner.mockRejectedValue(new Error("boom"));
    expect(await (await GET()).json()).toEqual({ mode: "recent", contacts: [], unavailable: true });
  });

  it("lists the producer's recent contacts", async () => {
    resolveOwner.mockResolvedValue({ id: "42" });
    recentContacts.mockResolvedValue([{ id: "9" }]);
    const res = await GET();
    expect(recentContacts.mock.calls[0][1]).toBe("42");
    expect((await res.json()).contacts).toEqual([{ id: "9" }]);
  });
});
