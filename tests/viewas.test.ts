import { describe, expect, it } from "vitest";
import { withAs } from "@/components/shell/viewAs";

describe("withAs", () => {
  it("adds ?as= to view-as pages only", () => {
    expect(withAs("/", "kim@getcertain.ca")).toBe("/?as=kim%40getcertain.ca");
    expect(withAs("/book", "kim@getcertain.ca")).toBe("/book?as=kim%40getcertain.ca");
    expect(withAs("/buddy?ask=Deal%201", "kim@getcertain.ca")).toBe("/buddy?ask=Deal+1&as=kim%40getcertain.ca");
    expect(withAs("/intake", "kim@getcertain.ca")).toBe("/intake");
    expect(withAs("/report", "kim@getcertain.ca")).toBe("/report");
  });

  it("leaves links alone in your own view", () => {
    expect(withAs("/book", null)).toBe("/book");
    expect(withAs("/", undefined)).toBe("/");
  });
});
