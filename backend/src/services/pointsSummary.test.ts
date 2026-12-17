import { describe, expect, it } from "vitest";
import type { MatchDetailDTO, PlayerDTO, SetTarget, Team } from "@maraffometro/shared";
import { pointsSummary, type SummaryContext } from "./pointsSummary";

const player = (name: string): PlayerDTO => ({ id: name, name, emoji: "🃏", color: "#000", motto: "", isGuest: false, deleted: false });

/** A match as the summary sees it: seats in order (0 and 2 are pair A), sets, and each player's before → after, ± and past sets. */
function scene(
  seats: [string, number, number, number, number][],
  sets: [number, number, SetTarget][],
): [MatchDetailDTO, SummaryContext] {
  const scored = sets.map(([a, b, target]) => ({ target, score: [a, b] as [number, number], winner: (a >= target || b >= target ? (a > b ? 0 : 1) : null) as Team | null }));
  const setsWon: [number, number] = [scored.filter((s) => s.winner === 0).length, scored.filter((s) => s.winner === 1).length];
  const m = {
    seats: seats.map(([n]) => player(n)),
    sets: scored,
    setsWon,
    winner: setsWon[0] === setsWon[1] ? null : setsWon[0] > setsWon[1] ? 0 : 1,
    ratingChanges: seats.map(([n, before, after]) => ({ playerId: n, before, after })),
  } as unknown as MatchDetailDTO;
  const ctx: SummaryContext = {
    setsBefore: new Map(seats.map(([n, , , , sets]) => [n, sets])),
    sd: new Map(seats.map(([n, , , sd]) => [n, sd])),
  };
  return [m, ctx];
}

describe("why the points moved", () => {
  it("explains a 2–1 whose sets cancel out (the real one of 17 December 2026)", () => {
    const lines = pointsSummary(
      ...scene(
        [
          ["Nicolò", 1540, 1541, 38, 66],
          ["Sofia", 1482, 1480, 44, 38],
          ["Marco", 1499, 1502, 40, 45],
          ["TorioCrema", 1505, 1503, 40, 53],
        ],
        [
          [47, 36, 41],
          [12, 43, 41],
          [37, 29, 31],
        ],
      ),
    );
    expect(lines[0]).toMatch(/^I favoriti erano Nicolò e Marco: 5\d% di vincere ogni set\.$/);
    expect(lines).toContain("Partita vinta da Nicolò e Marco 2–1, da favoriti.");
    expect(lines.join("\n")).toMatch(
      /Il 2° set, vinto da Sofia e TorioCrema 43–12 \(un distacco di 31, che conta quasi il doppio di una vittoria tirata\), vale .* tutto quello che hanno fatto Nicolò e Marco/,
    );
    expect(lines.join("\n")).not.toContain("è stato vinto con");
    expect(lines).toContain("Vincere la partita, oltre ai set, dà qualche punto in più a Nicolò e Marco.");
    expect(lines.find((l) => l.startsWith("- Sofia"))).toMatch(/^- Sofia −2: /);
  });

  it("explains a narrow single set won by the favourites", () => {
    const lines = pointsSummary(
      ...scene(
        [
          ["Ale", 1560, 1563, 40, 60],
          ["Bea", 1480, 1477, 40, 60],
          ["Cico", 1540, 1543, 40, 60],
          ["Dani", 1470, 1467, 40, 60],
        ],
        [[41, 38, 41]],
      ),
    );
    expect(lines[1]).toBe("Set secco a 41, vinto da Ale e Cico 41–38: hanno vinto i favoriti, cioè il risultato atteso, quindi sposta poco.");
    expect(lines.join("\n")).not.toContain("distacco");
    expect(lines.join("\n")).not.toContain("Vincere la partita");
    expect(lines).toContain("- Ale +3: tutto da questa partita.");
  });

  it("explains an upset, and why a newcomer moves more", () => {
    const lines = pointsSummary(
      ...scene(
        [
          ["Ale", 1460, 1490, 69, 0],
          ["Bea", 1540, 1530, 40, 60],
          ["Cico", 1480, 1492, 42, 50],
          ["Dani", 1550, 1538, 42, 50],
        ],
        [[31, 5, 31]],
      ),
    );
    expect(lines[1]).toContain("hanno vinto gli sfavoriti, ed è la sorpresa che sposta di più");
    expect(lines).toContain("Il set è stato vinto con un distacco di 26, che conta quasi il doppio di una vittoria tirata.");
    expect(lines.find((l) => l.startsWith("- Ale"))).toContain("era la sua prima partita, quindi si muove di più");
  });

  it("leaves out a set left halfway", () => {
    const lines = pointsSummary(
      ...scene(
        [
          ["Ale", 1500, 1505, 45, 20],
          ["Bea", 1500, 1495, 45, 20],
          ["Cico", 1500, 1505, 45, 20],
          ["Dani", 1500, 1495, 45, 20],
        ],
        [
          [41, 30, 41],
          [20, 25, 41],
        ],
      ),
    );
    expect(lines[0]).toBe("Prima della partita le coppie erano alla pari.");
    expect(lines).toContain("Il set lasciato a metà non conta per la classifica.");
    expect(lines.join("\n")).not.toContain("Vincere la partita");
  });
});
