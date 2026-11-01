import { computed, ref } from "vue";
import { mostRecentGroup, type GroupRefDTO } from "@maraffometro/shared";
import { useMe } from "@/api/queries";

const KEY = "maraffometro.group";
/** The last compagnia whose link was opened on this device, member or not. */
const VISITED_KEY = "maraffometro.visited-group";
/** After a compagnia link opened while signed out: where to go once signed in. */
const PENDING_KEY = "maraffometro.pending-group";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // No storage: the choice lasts as long as the page.
  }
}

function readVisited(): GroupRefDTO | null {
  try {
    return JSON.parse(read(VISITED_KEY) ?? "null") as GroupRefDTO | null;
  } catch {
    return null;
  }
}

const chosen = ref<string | null>(read(KEY));
const visited = ref<GroupRefDTO | null>(readVisited());

/**
 * The compagnia the leaderboard and the matches tab show. Remembered on the
 * device. Until chosen (or if the player left it), the one of their latest
 * match; with none of their own (signed out, say), the last one whose link
 * was opened here.
 */
export function useCurrentGroup() {
  const { data: me } = useMe();
  const groups = computed(() => me.value?.groups ?? []);
  const current = computed<GroupRefDTO | null>(
    () =>
      groups.value.find((g) => g.id === chosen.value) ??
      (visited.value?.id === chosen.value ? visited.value : null) ??
      mostRecentGroup(groups.value) ??
      visited.value,
  );
  function select(id: string) {
    chosen.value = id;
    write(KEY, id);
  }
  /** Shows a compagnia the player may not be in, opened from its link. */
  function view(group: GroupRefDTO) {
    visited.value = { id: group.id, slug: group.slug, name: group.name };
    write(VISITED_KEY, JSON.stringify(visited.value));
    select(group.id);
  }
  return { groups, current, select, view };
}

export function rememberPendingGroup(slug: string | null): void {
  write(PENDING_KEY, slug);
}

/** The compagnia link to come back to after signing in, read once. */
export function takePendingGroup(): string | null {
  const slug = read(PENDING_KEY);
  write(PENDING_KEY, null);
  return slug;
}
