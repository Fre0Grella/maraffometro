/**
 * Tells the server about the match being scored on this phone, so the
 * compagnia's home page shows it in progress. Best-effort: never queued,
 * never retried on its own, never in the scorekeeper's way. Offline, the
 * next change after the signal returns sends the latest state.
 * See docs/design/live-matches.md.
 */
import { watch, type WatchStopHandle } from "vue";
import { api } from "@/api/client";
import { useLiveMatch } from "@/stores/live";

/** Hands come every few minutes; a burst of taps (an undo) sends once. */
export const REPORT_DELAY_MS = 2_000;

export function reportLiveMatch(conditions: { signedIn: () => boolean; online: () => boolean }): WatchStopHandle {
  const live = useLiveMatch();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastSent = "";
  let lastId: string | null = null;

  const stop = watch(
    () => [live.state?.id ?? null, JSON.stringify(live.toLiveReport()), conditions.online(), conditions.signedIn()] as const,
    ([id, report, online, signedIn]) => {
      clearTimeout(timer);
      // The match was finished or discarded: it is no longer in progress.
      if (lastId && lastId !== id) {
        if (signedIn && online) api(`/live/${lastId}`, { method: "DELETE" }).catch(() => {});
        lastSent = "";
      }
      lastId = id;
      if (!id || report === "null" || !online || !signedIn || report === lastSent) return;
      timer = setTimeout(() => {
        api(`/live/${id}`, { method: "PUT", body: JSON.parse(report) })
          .then(() => (lastSent = report))
          .catch(() => {});
      }, REPORT_DELAY_MS);
    },
    { immediate: true },
  );
  return () => {
    clearTimeout(timer);
    stop();
  };
}
