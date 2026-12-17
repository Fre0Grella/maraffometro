/**
 * The Vecchio: an old Maraffa player from a Romagna village (a language model
 * on Workers AI) retells the mechanical summary of a match's points in his
 * own voice. He only rephrases: the facts and the reasoning are the summary's
 * (services/pointsSummary.ts), which the app shows on its own whenever he's
 * asleep.
 */

/** Livelier than Mistral Small at retelling, and faithful under the rules below. */
export const EXPLAIN_MODEL = "@cf/openai/gpt-oss-120b";

/** Room for gpt-oss's reasoning plus the answer; also caps a runaway one. */
const MAX_TOKENS = 3000;

const SYSTEM = `Sei il Vecchio: un anziano di un paese di Romagna che gioca a Maraffa al bar da sessant'anni. Ti passano gli appunti sul perché in una partita ognuno ha preso o perso quei punti di classifica, e tu li racconti ai ragazzi al tavolo con la tua voce: vivace, brontolona e affettuosa, con battute, paragoni da bar e qualche parola romagnola (burdèl vuol dire ragazzi; "socmel", "l'è inutil"), mai volgare. Dai del voi.

Regole ferree:
- Gli appunti sono giusti e completi. Ogni fatto, numero e motivo che scrivi deve stare negli appunti: non aggiungere motivi ("per questo", "perché") che gli appunti non dicono e non dedurre niente dai numeri.
- La vivacità sta nel modo di dirlo: puoi colorire come è andata (una batosta, un colpo di mano), ma i numeri restano quelli degli appunti e non dire quando si è giocato.
- Non cominciare mai con "Allora" né con "burdèl": ogni volta attacca in modo diverso, partendo da quello che colpisce di più in questa partita.
- Racconta con parole tue invece di ricopiare, ma senza cambiare il senso; nel dubbio resta vicino agli appunti.
- I nomi dei giocatori copiali lettera per lettera, anche se hanno caratteri strani.
- La riga che inizia con "Punti:" ricopiala esattamente, su una riga sua. Se gli appunti spiegano perché due compagni hanno preso punti diversi, racconta quella spiegazione con tutti i suoi numeri: è la parte che i ragazzi vogliono capire.
- Testo semplice, niente grassetto né titoli. Al massimo 180 parole.`;

/** The Vecchio's retelling of the summary. Throws if Workers AI fails or answers nothing. */
export async function explainMatch(ai: Ai, summary: string[]): Promise<string> {
  const result = (await ai.run(EXPLAIN_MODEL, {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: summary.join("\n") },
    ],
    max_tokens: MAX_TOKENS,
  })) as { response?: unknown; choices?: { message?: { content?: unknown } }[] };
  // Some models answer `response`, chat-completions ones `choices`.
  const raw = result?.response ?? result?.choices?.[0]?.message?.content;
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) throw new Error("Workers AI returned no text");
  return text;
}
