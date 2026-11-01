import { describe, expect, it } from "vitest";
import { mostRecentGroup, suggestGroup } from "./groups";

// Marco and Luca are in both; Università was played in last.
const uni = { id: "uni", lastPlayedAt: "2026-10-30T12:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z" };
const volley = { id: "volley", lastPlayedAt: "2026-10-20T20:00:00.000Z", createdAt: "2026-10-01T00:00:00.000Z" };
const groups = [volley, uni];
const both = ["uni", "volley"];

describe("suggestGroup", () => {
  it("picks the compagnia most of the table belongs to", () => {
    expect(suggestGroup(groups, [both, both, ["uni"], ["uni"]])?.id).toBe("uni");
    expect(suggestGroup(groups, [both, both, ["volley"], ["volley"]])?.id).toBe("volley");
  });

  it("breaks a tie with the most recent compagnia", () => {
    // Two brand-new guests: 2–2, and Università was played in last.
    expect(suggestGroup(groups, [both, both, [], []])?.id).toBe("uni");
    const volleyLater = { ...volley, lastPlayedAt: "2026-10-31T20:00:00.000Z" };
    expect(suggestGroup([volleyLater, uni], [both, both, [], []])?.id).toBe("volley");
  });

  it("with nobody seated, is the compagnia of the last match", () => {
    expect(suggestGroup(groups, [])?.id).toBe("uni");
  });

  it("prefers a compagnia played in over one never played in, then the newest", () => {
    const fresh = { id: "fresh", lastPlayedAt: null, createdAt: "2026-10-31T00:00:00.000Z" };
    expect(suggestGroup([fresh, uni], [])?.id).toBe("uni");
    const older = { id: "older", lastPlayedAt: null, createdAt: "2026-01-01T00:00:00.000Z" };
    expect(mostRecentGroup([older, fresh])?.id).toBe("fresh");
  });

  it("has nothing to suggest without compagnie", () => {
    expect(suggestGroup([], [[]])).toBeNull();
    expect(mostRecentGroup([])).toBeNull();
  });
});
