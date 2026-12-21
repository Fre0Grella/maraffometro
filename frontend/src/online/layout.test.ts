import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CHOICE, fan, fanHit, parseChoice, relSeat, remaining, throttleChanged } from "./layout";

describe("table layout", () => {
  afterEach(() => vi.useRealTimers());

  it("seats counterclockwise from mine", () => {
    expect([0, 1, 2, 3].map((s) => relSeat(s as 0, 2))).toEqual([2, 3, 0, 1]);
  });

  it("fits ten cards on a small phone and finds the one under the finger", () => {
    for (const open of [false, true]) {
      const f = fan(10, 348, open);
      expect(f.left).toBeGreaterThanOrEqual(0);
      expect(f.left + f.step * 9 + f.cardWidth).toBeLessThanOrEqual(348);
      for (let i = 0; i < 10; i++) expect(fanHit(f, f.left + f.step * i + 1)).toBe(i);
      expect(fanHit(f, f.left - 1)).toBeNull();
      expect(fanHit(f, -50, true)).toBe(0);
      expect(fanHit(f, 999, true)).toBe(9);
    }
    expect(fanHit(fan(1, 348, true), 174)).toBe(0);
    expect(fanHit(fan(0, 348, true), 174)).toBeNull();
  });

  it("accepts only dealings of ten cards from storage", () => {
    expect(remaining([1, 2, 3])).toBe(4);
    const good = { direction: 1, firstRel: 2, batches: [3, 7] };
    expect(parseChoice(JSON.stringify(good))).toEqual(good);
    for (const bad of [null, "x", "{}", JSON.stringify({ ...good, batches: [5] })]) {
      expect(parseChoice(bad)).toEqual(DEFAULT_CHOICE);
    }
  });

  it("sends changed numbers at most once per interval, the last one included", () => {
    vi.useFakeTimers();
    const sent: number[] = [];
    const push = throttleChanged((n) => sent.push(n), 200);
    push(5);
    push(6);
    push(7);
    expect(sent).toEqual([5]);
    vi.advanceTimersByTime(200);
    expect(sent).toEqual([5, 7]);
    push(7);
    vi.advanceTimersByTime(400);
    expect(sent).toEqual([5, 7]);
  });
});
