import { describe, expect, it } from "vitest";
import type { MatchDetailDTO, PlayerDTO, SetTarget, Team } from "@maraffometro/shared";
import type { RatedResult } from "../rating/weights";
import { pointsSummary, type SummaryContext } from "./pointsSummary";

const player = (name: string): PlayerDTO => ({ id: name, name, emoji: "🃏", color: "#000", motto: "", isGuest: false, deleted: false });

/** A match as the summary sees it: seats in order (0 and 2 are pair A), sets, and each player's before → after, ± and past sets. */
function scene(
  seats: [string, number, number, number, number][],
  sets: [number, number, SetTarget][],
  pastSets: RatedResult[] = [],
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
    pastSets,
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
    expect(lines[0]).toMatch(/^Nicolò e Marco battono Sofia e TorioCrema 2–1\. Il sistema dava loro il 5\d% a set: quasi alla pari\.$/);
    expect(lines).toContain(
      "Il 2° set, vinto da Sofia e TorioCrema 43–12 (un distacco di 31, che conta quasi il doppio di una vittoria tirata), ha quasi annullato i set vinti da Nicolò e Marco: resta poco.",
    );
    expect(lines.join("\n")).not.toContain("è finito");
    expect(lines).toContain("Vincere la partita, oltre ai set, dà qualche punto in più a Nicolò e Marco.");
    expect(lines).toContain("Punti: Nicolò +1, Marco +3, Sofia −2, TorioCrema −2.");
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
    expect(lines[0]).toMatch(/^Vincono i favoriti: Ale e Cico battono Bea e Dani 41–38\. .*risultato atteso/);
    expect(lines.join("\n")).not.toContain("distacco");
    expect(lines.join("\n")).not.toContain("Vincere la partita");
    expect(lines.at(-1)).toBe("Punti: Ale +3, Cico +3, Bea −3, Dani −3.");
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
    expect(lines[0]).toMatch(/^Sorpresa, vincono gli sfavoriti: Ale e Cico battono Bea e Dani 31–5\./);
    expect(lines).toContain("Il set è finito 31–5: un distacco di 26 conta quasi il doppio di una vittoria tirata.");
    expect(lines).toContain("Ale è alla prima partita: il sistema non sa ancora quanto vale, quindi i suoi punti si muovono di più.");
    expect(lines.at(-1)).toMatch(/^Ale guadagna più di Cico \(\+30 invece di \+12\) perché il sistema conosce Ale meno bene \(±69 contro ±42\)/);
  });

  it("tells why partners got different points from their record with today's players", () => {
    const past = (winner: Team): RatedResult => ({ kind: "set", seats: ["Nicolò", "Sofia", "Pino", "TorioCrema"], winner, score: [41, 30], target: 41, playedAt: "2026-12-01" });
    const lines = pointsSummary(
      ...scene(
        [
          ["Nicolò", 1540, 1536, 40, 60],
          ["Sofia", 1480, 1477, 40, 60],
          ["Marco", 1520, 1523, 40, 60],
          ["TorioCrema", 1470, 1467, 40, 60],
        ],
        [[41, 38, 41]],
        [past(0), past(0), past(1)],
      ),
    );
    expect(lines.at(-1)).toBe(
      "Marco esce meglio di Nicolò (+3 invece di −4) per via delle partite passate di Nicolò: contro Sofia e TorioCrema ha giocato 3 set, vincendone 2. Ora che Sofia e TorioCrema risultano più deboli, quelle 2 vittorie di Nicolò valgono un po' meno, e questo toglie qualche punto a Nicolò.",
    );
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
    expect(lines[0]).toBe("Ale e Cico battono Bea e Dani 41–30. Prima della partita le coppie erano alla pari: né sorpresa né risultato scontato.");
    expect(lines).toContain("Il set lasciato a metà non conta per la classifica.");
    expect(lines.join("\n")).not.toContain("Vincere la partita");
  });
});
