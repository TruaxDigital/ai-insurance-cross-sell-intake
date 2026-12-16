import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/owners", () => ({
  loadOwners: async () => ({
    all: () => [
      { id: "1", email: "Zed@getcertain.ca", firstName: "Zed", lastName: "Young" },
      { id: "2", email: "amy@getcertain.ca", firstName: "Amy", lastName: "Adams" },
      { id: "3", email: "vendor@example.com", firstName: "Out", lastName: "Side" },
      { id: "4", email: null, firstName: "No", lastName: "Email" },
    ],
  }),
}));

const { resolveViewer, listProducers } = await import("@/lib/book/viewer");

beforeEach(() => {
  process.env.BOOK_ADMIN_EMAILS = "aaron@getcertain.ca,roberta@getcertain.ca";
  process.env.ALLOWED_EMAIL_DOMAIN = "getcertain.ca";
});

describe("view as producer", () => {
  it("lets an admin view as a staff producer", () => {
    expect(resolveViewer("Aaron@getcertain.ca", "Pat@GetCertain.ca")).toEqual({ me: "aaron@getcertain.ca", subject: "pat@getcertain.ca", admin: true, viewingOther: true });
    expect(resolveViewer("roberta@getcertain.ca", ["pat@getcertain.ca", "x@getcertain.ca"]).subject).toBe("pat@getcertain.ca");
  });

  it("gives everyone else their own view, whatever ?as= says", () => {
    expect(resolveViewer("pat@getcertain.ca", "aaron@getcertain.ca")).toEqual({ me: "pat@getcertain.ca", subject: "pat@getcertain.ca", admin: false, viewingOther: false });
  });

  it("ignores an empty, outside or malformed address", () => {
    for (const as of [undefined, null, "", "  ", "someone@example.com", "not an email", "a@b@getcertain.ca", "x@evilgetcertain.ca"]) {
      expect(resolveViewer("aaron@getcertain.ca", as).viewingOther).toBe(false);
    }
  });

  it("lists staff owners by name for the picker", async () => {
    expect(await listProducers()).toEqual([
      { email: "amy@getcertain.ca", name: "Amy Adams" },
      { email: "zed@getcertain.ca", name: "Zed Young" },
    ]);
  });
});
