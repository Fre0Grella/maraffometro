import { z } from "zod";
import { CALLS, DECK, SET_TARGETS, SUITS, type ToTable } from "@maraffometro/shared";

const seat = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
const target = z.literal(SET_TARGETS);

/** What a phone may send. Whether it's allowed right now is the rules' business (`act`). */
const message = z.discriminatedUnion("type", [
  z.object({ type: z.literal("sit") }),
  z.object({ type: z.literal("unseat"), seat }),
  z.object({ type: z.literal("swap"), a: seat, b: seat }),
  z.object({ type: z.literal("target"), target }),
  z.object({ type: z.literal("start") }),
  z.object({ type: z.literal("close") }),
  z.object({ type: z.literal("cut"), at: z.number() }),
  z.object({ type: z.literal("knock") }),
  z.object({
    type: z.literal("dealing"),
    dealing: z.object({
      direction: z.union([z.literal(1), z.literal(-1)]),
      first: seat,
      batches: z.array(z.number()).max(10),
    }),
  }),
  z.object({ type: z.literal("throw_batch") }),
  z.object({ type: z.literal("trump"), suit: z.literal(SUITS) }),
  z.object({ type: z.literal("play"), card: z.literal([...DECK]), calls: z.array(z.literal(CALLS)).max(CALLS.length) }),
  z.object({ type: z.literal("collect") }),
  z.object({ type: z.literal("next_hand") }),
  z.object({ type: z.literal("another_set"), target }),
  z.object({ type: z.literal("finish") }),
  z.object({ type: z.literal("want_end"), on: z.boolean() }),
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("resume") }),
  z.object({ type: z.literal("cutting"), at: z.int().min(1).max(DECK.length - 1) }),
  z.object({ type: z.literal("show_last_trick") }),
  z.object({ type: z.literal("wake"), seat }),
]) satisfies z.ZodType<ToTable>;

/** The message, or null if it isn't one of ours. */
export function parseMessage(raw: string | ArrayBuffer): ToTable | null {
  if (typeof raw !== "string") return null;
  try {
    return message.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}
