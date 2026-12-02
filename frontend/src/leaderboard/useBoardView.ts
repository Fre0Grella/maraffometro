import { computed, ref, toValue, type MaybeRefOrGetter } from "vue";
import type { LeaderboardEntryDTO } from "@maraffometro/shared";
import { readStored, writeStored } from "@/composables/storage";
import { defaultView, shownBoard, viewOffered, type BoardView } from "./view";

const KEY = "maraffometro.board-view";
/** Once tapped, the choice holds on this device for every compagnia. */
const stored = ref(readStored(KEY) as BoardView | null);

/** The leaderboard as the switch says to show it. */
export function useBoardView(
  board: MaybeRefOrGetter<LeaderboardEntryDTO[] | undefined>,
  viewerId: MaybeRefOrGetter<string | null | undefined>,
) {
  const entries = computed(() => toValue(board) ?? []);
  const offered = computed(() => viewOffered(entries.value));
  const view = computed<BoardView>(() => stored.value ?? defaultView(entries.value, toValue(viewerId)));
  const shown = computed(() => shownBoard(entries.value, view.value));
  const hidden = computed(() => entries.value.length - shown.value.length);
  function choose(v: BoardView) {
    stored.value = v;
    writeStored(KEY, v);
  }
  return { offered, view, shown, hidden, choose };
}
