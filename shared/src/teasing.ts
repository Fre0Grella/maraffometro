/** What players say and throw at each other across an online table. */
export const PHRASES = ["Te sbrighi?", "Beccami!", "'Ste carte fanno pietà", "Che culo!", "Ma dormi?", "Bella!"] as const;
export type Phrase = (typeof PHRASES)[number];

export const THROWABLES = ["pomodoro", "mattone", "secchio"] as const;
export type Throwable = (typeof THROWABLES)[number];

/** Between one phrase or throw and the player's next. */
export const TEASE_MS = 3000;

export const CHAT_MAX_LENGTH = 200;
/** Older lines are dropped. */
export const CHAT_KEPT = 50;

export interface ChatLine {
  /** Player id. */
  by: string;
  text: string;
  /** ISO time. */
  at: string;
}
