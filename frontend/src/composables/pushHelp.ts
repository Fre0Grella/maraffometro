/**
 * What to tell a player whose browser won't do push notifications, by
 * browser: which ones can't at all, and where the switch is in those that
 * hide it. The wording only; detection is `browserKind`, the state is
 * composables/push.ts. See docs/design/lfg.md, "Limits that matter".
 */
import type { PushState } from "./push";

export type BrowserKind = "brave" | "samsung" | "duckduckgo" | "firefox-focus" | "opera-mini" | "ios" | "other";

/**
 * From the user agent, plus Brave's own API (Brave's user agent says Chrome).
 * Vivaldi and ungoogled-chromium can't be told from Chrome: they get the
 * general advice.
 */
export function browserKind(userAgent: string, brave: boolean): BrowserKind {
  if (brave) return "brave";
  if (/DuckDuckGo\//i.test(userAgent)) return "duckduckgo";
  if (/Focus\/|Klar\//i.test(userAgent)) return "firefox-focus";
  if (/Opera Mini|OPiOS/i.test(userAgent)) return "opera-mini";
  if (/SamsungBrowser\//i.test(userAgent)) return "samsung";
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios";
  return "other";
}

const USE_ANOTHER = "Per riceverle apri Maraffometro con Chrome, Firefox, Edge, Samsung Internet o Safari.";

/** Browsers that never receive notifications from sites. */
const NEVER: Partial<Record<BrowserKind, string>> = {
  duckduckgo: `Il browser DuckDuckGo non riceve notifiche dai siti. ${USE_ANOTHER}`,
  "firefox-focus": `Firefox Focus non riceve notifiche dai siti. ${USE_ANOTHER}`,
  "opera-mini": `Opera Mini non riceve notifiche dai siti. ${USE_ANOTHER}`,
};

/** Where the switch is, in browsers that have one but keep it off or hidden. */
const SWITCH: Partial<Record<BrowserKind, string>> = {
  brave:
    "Brave blocca le notifiche: in Impostazioni → Privacy e sicurezza attiva «Usa i servizi Google per i messaggi push», riavvia Brave e riprova. Su Android, consenti anche le notifiche al sito e a Brave.",
  samsung:
    "Su Samsung Internet: Impostazioni → Siti e download → Notifiche, consenti maraffometro.pages.dev; poi riprova.",
};

/** Why notifications can't be turned on here, for the state the app found; null when nothing needs saying. */
export function stateHelp(state: PushState, kind: BrowserKind): string | null {
  switch (state) {
    case "install":
      return "Su iPhone le notifiche arrivano solo all'app installata: in Safari, Condividi → Aggiungi alla schermata Home, poi aprila da lì.";
    case "unsupported":
      return NEVER[kind] ?? `Questo browser non riceve notifiche, oppure sei in una finestra privata o in incognito. ${USE_ANOTHER}`;
    case "denied":
      return "Hai bloccato le notifiche per questo sito: riattivale dalle impostazioni del sito nel browser (l'icona accanto all'indirizzo), poi ricarica.";
    case "unavailable":
      return "Le notifiche non sono ancora attive su Maraffometro.";
    default:
      return null;
  }
}

/** Turning them on failed although the browser seemed able to. */
export function failureHelp(kind: BrowserKind): string {
  return (
    NEVER[kind] ??
    SWITCH[kind] ??
    `Non sono riuscito ad attivarle. Controlla di non essere in una finestra privata o in incognito. Alcuni browser (Vivaldi, ungoogled-chromium) non le supportano: ${USE_ANOTHER.charAt(0).toLowerCase()}${USE_ANOTHER.slice(1)}`
  );
}

/** Shown once they're on: the usual reasons a notification doesn't show up on a phone. */
export const NOT_ARRIVING =
  "Non arrivano? Controlla che il telefono consenta le notifiche al browser (o all'app installata) e che il risparmio energetico non lo blocchi.";
