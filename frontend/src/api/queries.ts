import { computed, type MaybeRefOrGetter, toValue } from "vue";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import type {
  ClaimCodeDTO,
  GroupDetailDTO,
  LeaderboardEntryDTO,
  LfgCreateDTO,
  LfgDTO,
  LfgReplyDTO,
  LiveMatchDTO,
  MatchDetailDTO,
  MatchSummaryDTO,
  MeDTO,
  NotificationsDTO,
  OnlineTableDTO,
  PickablePlayerDTO,
  PlayerDTO,
  PlayerStatsDTO,
  PlayerUpdateDTO,
  Vote,
} from "@maraffometro/shared";
import { api, ApiError } from "./client";
import { clearApiCache } from "@/composables/pwa";
import { disablePush } from "@/composables/push";

export const keys = {
  me: ["me"] as const,
  players: ["players"] as const,
  leaderboard: (group: string) => ["leaderboard", group] as const,
  matches: (group: string, player?: string) => ["matches", group, player ?? "all"] as const,
  match: (id: string) => ["match", id] as const,
  stats: (id: string, scope: string) => ["stats", id, scope] as const,
  group: (slug: string) => ["group", slug] as const,
  notifications: ["notifications"] as const,
  live: (group: string) => ["live", group] as const,
  searches: (group: string) => ["lfg", "group", group] as const,
  search: (id: string) => ["lfg", id] as const,
  online: (id: string) => ["online", id] as const,
};

/** The signed-in player, or null when nobody is. */
export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      try {
        return await api<MeDTO>("/me");
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 5 * 60_000,
  });
}

/** Who the signed-in player can seat, with the compagnie each shares with them. */
export function usePlayers() {
  return useQuery({ queryKey: keys.players, queryFn: () => api<PickablePlayerDTO[]>("/players") });
}

/** A compagnia's leaderboard; idle until there is a compagnia to show. */
export function useLeaderboard(group: MaybeRefOrGetter<string | undefined>) {
  return useQuery({
    queryKey: computed(() => keys.leaderboard(toValue(group) ?? "")),
    queryFn: () => api<LeaderboardEntryDTO[]>(`/leaderboard?group=${toValue(group)}`),
    enabled: computed(() => !!toValue(group)),
  });
}

export function useMatches(group: MaybeRefOrGetter<string | undefined>, limit = 20) {
  return useQuery({
    queryKey: computed(() => keys.matches(toValue(group) ?? "")),
    queryFn: () => api<MatchSummaryDTO[]>(`/matches?group=${toValue(group)}&limit=${limit}`),
    enabled: computed(() => !!toValue(group)),
  });
}

export function useMatch(id: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => keys.match(toValue(id))),
    queryFn: () => api<MatchDetailDTO>(`/matches/${toValue(id)}`),
  });
}

/** `scope`: a compagnia id, or "all". The answer says which scope it really used. */
export function usePlayerStats(id: MaybeRefOrGetter<string>, scope: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => keys.stats(toValue(id), toValue(scope))),
    queryFn: () => api<PlayerStatsDTO>(`/players/${toValue(id)}/stats?group=${toValue(scope)}`),
  });
}

/**
 * Whatever a recorded or voided match changes. The player's compagnie too:
 * a first match can start one, and seating someone makes them a member.
 */
export function invalidateResults(qc: ReturnType<typeof useQueryClient>) {
  for (const key of [["leaderboard"], ["matches"], ["match"], ["stats"], ["group"], keys.me, keys.players]) {
    qc.invalidateQueries({ queryKey: key });
  }
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: PlayerUpdateDTO) => api<MeDTO>("/me", { method: "PUT", body: p }),
    onSuccess: (me) => {
      qc.setQueryData(keys.me, me);
      qc.invalidateQueries({ queryKey: keys.players });
      invalidateResults(qc);
    },
  });
}

export function useCreateGuest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api<PlayerDTO>("/players/guests", { method: "POST", body: { name } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.players }),
  });
}

export function useClaimCode() {
  return useMutation({
    mutationFn: (guestId: string) => api<ClaimCodeDTO>(`/players/${guestId}/claim-code`, { method: "POST" }),
  });
}

export function useClaim() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => api<{ claimed: PlayerDTO }>("/me/claim", { method: "POST", body: { code } }),
    onSuccess: () => invalidateResults(qc),
  });
}

// ── Compagnie ──────────────────────────────────────────────────────────────

/** The invite link's page; for anyone, members see more. */
export function useGroup(slug: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => keys.group(toValue(slug))),
    queryFn: () => api<GroupDetailDTO>(`/groups/${toValue(slug)}`),
  });
}

/** The compagnia page after a change: stored as the answer, and everything it affects refreshed. */
function useGroupMutation<A, R extends GroupDetailDTO | { status: string }>(fn: (args: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (data: R) => {
      if ("slug" in data) qc.setQueryData(keys.group(data.slug), data);
      invalidateResults(qc);
      qc.invalidateQueries({ queryKey: keys.notifications });
    },
  });
}

export function useJoinGroup() {
  return useGroupMutation((slug: string) => api<GroupDetailDTO>(`/groups/${slug}/join`, { method: "POST" }));
}

export function useRenameGroup() {
  return useGroupMutation(({ slug, name }: { slug: string; name: string }) =>
    api<GroupDetailDTO>(`/groups/${slug}`, { method: "PUT", body: { name } }),
  );
}

export function useProposeRemoval() {
  return useGroupMutation(({ slug, playerId }: { slug: string; playerId: string }) =>
    api<{ status: string }>(`/groups/${slug}/removals`, { method: "POST", body: { playerId } }),
  );
}

export function useVoteRemoval() {
  return useGroupMutation(({ slug, id, vote }: { slug: string; id: string; vote: Vote }) =>
    api<{ status: string }>(`/groups/${slug}/removals/${id}/vote`, { method: "POST", body: { vote } }),
  );
}

/** Site admins only: removes a member without a vote. */
export function useAdminRemove() {
  return useGroupMutation(({ slug, playerId }: { slug: string; playerId: string }) =>
    api<GroupDetailDTO>(`/groups/${slug}/members/${playerId}/remove`, { method: "POST" }),
  );
}

// ── Notifications ──────────────────────────────────────────────────────────

/**
 * The bell. A plain GET, polled every minute and whenever the app comes back
 * to the front; only for a signed-in player.
 */
export function useNotifications(enabled: MaybeRefOrGetter<boolean>) {
  return useQuery({
    queryKey: keys.notifications,
    queryFn: () => api<NotificationsDTO>("/notifications"),
    enabled: computed(() => toValue(enabled)),
    refetchInterval: 60_000,
    staleTime: 15_000,
  });
}

export function useMarkNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) => api<{ ok: true }>("/notifications/read", { method: "POST", body: { ids } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.notifications }),
  });
}

/** Opens a vote on deleting a match; the caller's vote counts as yes. */
export function useProposeDeletion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      api<{ status: "open" | "approved" | "rejected" }>(`/matches/${matchId}/deletion`, { method: "POST" }),
    onSuccess: () => invalidateResults(qc),
  });
}

export function useVoteDeletion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ matchId, vote }: { matchId: string; vote: "yes" | "no" }) =>
      api<{ status: "open" | "approved" | "rejected" }>(`/matches/${matchId}/deletion/vote`, {
        method: "POST",
        body: { vote },
      }),
    onSuccess: () => {
      invalidateResults(qc);
      qc.invalidateQueries({ queryKey: keys.notifications });
    },
  });
}

/** Admins only: deletes a match without a vote. */
export function useVoidMatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/matches/${id}/void`, { method: "POST" }),
    onSuccess: () => invalidateResults(qc),
  });
}

/**
 * "Perché questi punti?": the Vecchio's retelling, or null when he's asleep
 * (or the player is signed out); the summary it retells comes either way.
 */
export function useExplainMatch() {
  return useMutation({
    mutationFn: (id: string) => api<{ text: string | null; lines: string[] }>(`/matches/${id}/explain`, { method: "POST" }),
  });
}

export function useDeleteAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await disablePush().catch(() => {});
      return api<{ ok: true }>("/me", { method: "DELETE" });
    },
    onSuccess: () => {
      clearApiCache();
      qc.setQueryData(keys.me, null);
      qc.invalidateQueries({ queryKey: keys.players });
      invalidateResults(qc);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    // The next person to sign in on this phone shouldn't get this player's calls.
    mutationFn: async () => {
      await disablePush().catch(() => {});
      return api<{ ok: true }>("/session", { method: "DELETE" });
    },
    onSuccess: () => {
      clearApiCache();
      qc.setQueryData(keys.me, null);
    },
  });
}

// ── Matches in progress ────────────────────────────────────────────────────

/** The compagnia's matches being played now; refreshed every 30 s while shown. */
export function useLiveMatches(group: MaybeRefOrGetter<string | undefined>) {
  return useQuery({
    queryKey: computed(() => keys.live(toValue(group) ?? "")),
    queryFn: () => api<LiveMatchDTO[]>(`/live?group=${toValue(group)}`),
    enabled: computed(() => !!toValue(group)),
    refetchInterval: 30_000,
    staleTime: 10_000,
  });
}

// ── Looking for players ────────────────────────────────────────────────────

/** The compagnia's open searches, for its members' home page. */
export function useOpenSearches(group: MaybeRefOrGetter<string | undefined>, enabled: MaybeRefOrGetter<boolean>) {
  return useQuery({
    queryKey: computed(() => keys.searches(toValue(group) ?? "")),
    queryFn: () => api<LfgDTO[]>(`/lfg?group=${toValue(group)}`),
    enabled: computed(() => !!toValue(group) && toValue(enabled)),
    refetchInterval: 30_000,
    staleTime: 10_000,
  });
}

/** One search, refreshed every 5 s while it's open: answers come in live. */
export function useSearch(id: MaybeRefOrGetter<string | undefined>) {
  return useQuery({
    queryKey: computed(() => keys.search(toValue(id) ?? "")),
    queryFn: () => api<LfgDTO>(`/lfg/${toValue(id)}`),
    enabled: computed(() => !!toValue(id)),
    refetchInterval: (q) => (q.state.data?.status === "open" ? 5_000 : false),
  });
}

/** Every change answers the search as it now is. */
function useSearchMutation<A>(fn: (args: A) => Promise<LfgDTO>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (s) => {
      qc.setQueryData(keys.search(s.id), s);
      qc.invalidateQueries({ queryKey: keys.searches(s.group.id) });
    },
  });
}

export function useStartSearch() {
  return useSearchMutation((body: LfgCreateDTO) => api<LfgDTO>("/lfg", { method: "POST", body }));
}

export function useReply() {
  return useSearchMutation(({ id, reply }: { id: string; reply: LfgReplyDTO }) =>
    api<LfgDTO>(`/lfg/${id}/reply`, { method: "PUT", body: reply }),
  );
}

export function useTake() {
  return useSearchMutation(({ id, playerId, undo }: { id: string; playerId: string; undo?: boolean }) =>
    api<LfgDTO>(`/lfg/${id}/${undo ? "untake" : "take"}`, { method: "POST", body: { playerId } }),
  );
}

export function useStopSearch() {
  return useSearchMutation((id: string) => api<LfgDTO>(`/lfg/${id}/stop`, { method: "POST" }));
}

export function useSetPlace() {
  return useSearchMutation(({ id, place }: { id: string; place: string }) =>
    api<LfgDTO>(`/lfg/${id}`, { method: "PATCH", body: { place } }),
  );
}

/** Whether a compagnia's searches push to the player. */
export function useGroupCalls() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, on }: { slug: string; on: boolean }) =>
      api<{ on: boolean }>(`/groups/${slug}/lfg-push`, { method: "PUT", body: { on } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
}

// ── Online tables ──────────────────────────────────────────────────────────

/** What a table's link shows before its socket opens. */
export function useOnlineTable(id: MaybeRefOrGetter<string>, enabled: MaybeRefOrGetter<boolean> = true) {
  return useQuery({
    enabled: computed(() => toValue(enabled)),
    queryKey: computed(() => keys.online(toValue(id))),
    queryFn: () => api<OnlineTableDTO>(`/online/${toValue(id)}`),
  });
}

export function useOpenTable() {
  return useMutation({
    mutationFn: (groupId: string) => api<{ id: string }>("/online", { method: "POST", body: { groupId } }),
  });
}
