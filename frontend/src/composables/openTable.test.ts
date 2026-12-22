import { expect, it } from "vitest";
import { noteTable, openTable } from "./openTable";

it("remembers the table I'm at until that one is over", () => {
  noteTable("a", true);
  expect(localStorage.getItem("maraffometro.online-table")).toBe("a");
  noteTable("b", false); // only looked at another one
  expect(openTable.value).toBe("a");
  noteTable("a", false);
  expect(openTable.value).toBeNull();
  expect(localStorage.getItem("maraffometro.online-table")).toBeNull();
});
