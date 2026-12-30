import { expect, it } from "vitest";
import type { TableView } from "@maraffometro/shared";
import { soundsBetween } from "./sounds";

const view = (v: Partial<TableView>) => ({ phase: "play", mySeat: 0, waitingFor: [1], trick: [], thrown: 0, paused: null, ...v }) as TableView;
const card = (...calls: string[]) => ({ seat: 1, card: "coppe_4", calls }) as TableView["trick"][number];

it("plays what just happened, and nothing for a view that repeats", () => {
  expect(soundsBetween(view({}), view({}))).toEqual([]);
  expect(soundsBetween(view({}), view({ trick: [card()], waitingFor: [0] }))).toEqual(["card", "turn"]);
  expect(soundsBetween(view({}), view({ trick: [card("busso", "striscio")] }))).toEqual(["knock", "slide"]);
  expect(soundsBetween(view({ trick: Array(4).fill(card()) }), view({ phase: "count" }))).toEqual(["gather", "count"]);
  expect(soundsBetween(view({ phase: "cut" }), view({ phase: "deal", dealing: null }))).toEqual(["knock"]);
});
