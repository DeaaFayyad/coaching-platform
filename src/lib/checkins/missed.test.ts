import { describe, expect, it } from "vitest";
import { groupMissed } from "./missed";

describe("missed check-ins, one row per client", () => {
  it("groups by client, newest first, with each date once", () => {
    const g = groupMissed([
      { clientId: "o", clientName: "Olivia", dueOn: "2026-10-12" },
      { clientId: "n", clientName: "Noah", dueOn: "2026-10-26" },
      { clientId: "o", clientName: "Olivia", dueOn: "2026-10-26" },
      { clientId: "o", clientName: "Olivia", dueOn: "2026-10-19" },
      { clientId: "o", clientName: "Olivia", dueOn: "2026-10-19" },
    ]);
    expect(g).toEqual([
      { clientId: "n", clientName: "Noah", dates: ["2026-10-26"] },
      { clientId: "o", clientName: "Olivia", dates: ["2026-10-26", "2026-10-19", "2026-10-12"] },
    ]);
  });
  it("breaks ties by name and copes with nothing", () => {
    expect(groupMissed([{ clientId: "b", clientName: "Ben", dueOn: "2026-10-26" }, { clientId: "a", clientName: "Amy", dueOn: "2026-10-26" }]).map((x) => x.clientName)).toEqual(["Amy", "Ben"]);
    expect(groupMissed([])).toEqual([]);
  });
});
