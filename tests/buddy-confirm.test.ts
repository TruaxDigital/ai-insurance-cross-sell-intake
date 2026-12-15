import { beforeEach, describe, expect, it, vi } from "vitest";

// The confirm route: sign-in, owner checks and one-time tokens.
const state = vi.hoisted(() => ({
  session: null as null | { user: { email: string } },
  owner: null as null | { id: string; name: string },
  spent: new Set<string>(),
  applied: 0,
  failApply: false,
  undoMsg: "" as string,
}));

vi.mock("@/lib/auth", () => ({ getStaffSession: async () => state.session }));
vi.mock("@/lib/book/service", () => ({ resolveOwner: async () => state.owner }));
vi.mock("@/lib/buddy/confirms", () => ({
  claimToken: async (jti: string) => (state.spent.has(jti) ? false : (state.spent.add(jti), true)),
  releaseToken: async (jti: string) => void state.spent.delete(jti),
}));
vi.mock("@/lib/buddy/proposals", async (orig) => {
  const real = await orig<typeof import("@/lib/buddy/proposals")>();
  return {
    ...real,
    applyProposal: async () => {
      if (state.undoMsg) throw new real.ProposalError(state.undoMsg);
      if (state.failApply) throw new Error("HubSpot down");
      state.applied++;
      return { link: "https://app.hubspot.com/x", noteLogged: true };
    },
  };
});

const { POST } = await import("@/app/api/buddy/confirm/route");
const { signProposal } = await import("@/lib/buddy/proposals");

const token = () =>
  signProposal({
    v: 1, kind: "add_note", email: "pat@getcertain.ca", ownerId: "111", objectType: "contacts", id: "1",
    recordName: "ZZTEST", set: {}, before: {}, lines: [], note: "hi", jti: "jti-1", exp: Date.now() + 60_000,
  });
const post = (t: string) => POST(new Request("http://x/api/buddy/confirm", { method: "POST", body: JSON.stringify({ token: t }) }));

beforeEach(() => {
  process.env.NEXTAUTH_SECRET = "test-secret";
  state.session = { user: { email: "pat@getcertain.ca" } };
  state.owner = { id: "111", name: "Pat" };
  state.spent.clear();
  state.applied = 0;
  state.failApply = false;
  state.undoMsg = "";
});

describe("POST /api/buddy/confirm", () => {
  it("needs a signed-in user", async () => {
    state.session = null;
    expect((await post(token())).status).toBe(401);
  });

  it("refuses when the HubSpot owner no longer matches the token", async () => {
    state.owner = { id: "222", name: "Pat" };
    const res = await post(token());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/owner record changed/);
    expect(state.applied).toBe(0);
  });

  it("saves once, then refuses a replay of the same token", async () => {
    const t = token();
    expect((await post(t)).status).toBe(200);
    const again = await post(t);
    expect(again.status).toBe(409);
    expect(state.applied).toBe(1);
  });

  it("frees the token when HubSpot refuses, so the producer can retry", async () => {
    state.failApply = true;
    const res = await post(token());
    expect(res.status).toBe(502);
    expect(state.spent.size).toBe(0);
    state.failApply = false;
    expect((await post(token())).status).toBe(200);
  });

  it("passes an undo message through as a 400 and frees the token", async () => {
    state.undoMsg = "Buddy undid the change. Nothing changed.";
    const res = await post(token());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(state.undoMsg);
    expect(state.spent.size).toBe(0);
  });

  it("refuses a forged token", async () => {
    expect((await post("abc.def")).status).toBe(400);
  });
});
