<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useQueryClient } from "@tanstack/vue-query";
import { useRegisterSW } from "virtual:pwa-register/vue";
import type { PickablePlayerDTO } from "@maraffometro/shared";
import { api, ApiError } from "@/api/client";
import { invalidateResults, keys, useMe, useOnlineTable } from "@/api/queries";
import { takePendingPath, useCurrentGroup } from "@/composables/group";
import { noteTable, openTable } from "@/composables/openTable";
import { online } from "@/composables/pwa";
import { refreshPush } from "@/composables/push";
import { reportLiveMatch } from "@/composables/liveReporter";
import { useLiveMatch } from "@/stores/live";
import { useOutbox } from "@/stores/outbox";
import PlayerAvatar from "@/components/PlayerAvatar.vue";
import NotificationBell from "@/components/NotificationBell.vue";
import GroupSwitcher from "@/components/GroupSwitcher.vue";

const route = useRoute();
const router = useRouter();
const { data: me } = useMe();
const { groups } = useCurrentGroup();
const live = useLiveMatch();
const outbox = useOutbox();
const qc = useQueryClient();

const onTable = computed(() => route.name === "live" || route.name === "online");
/** Not where it would lead nowhere new: the table, starting a match, signing in. */
const showPlay = computed(() => !["live", "online", "new", "login"].includes(route.name as string));
const waiting = computed(() => outbox.pending.filter((p) => !p.error).length);
const refused = computed(() => outbox.pending.filter((p) => p.error).length);

async function flush() {
  if (!online.value) return;
  if ((await outbox.flush()) > 0) invalidateResults(qc);
}

// The service worker: precaches the app, and offers new versions instead of
// swapping them in, so nobody's match gets reloaded under them.
const { needRefresh, updateServiceWorker } = useRegisterSW({
  // Register now: this runs after the page's load event, which a deferred
  // registration would wait for in vain.
  immediate: true,
  onRegisterError(error) {
    console.error("[sw] registration failed", error);
  },
  onRegisteredSW(_url, registration) {
    if (registration) setInterval(() => registration.update().catch(() => {}), 60 * 60 * 1000);
  },
});

// Load the player list while there's signal, so the service worker has it
// for seating players offline.
watch(
  [me, online],
  ([player, isOnline]) => {
    if (player && isOnline) qc.prefetchQuery({ queryKey: keys.players, queryFn: () => api<PickablePlayerDTO[]>("/players") });
  },
  { immediate: true },
);

// The online table to go back to, unless nobody else is there: forgotten once it's over or deleted.
const { data: table, error: tableError } = useOnlineTable(
  () => openTable.value ?? "",
  () => !!me.value && !!openTable.value,
);
watch([table, tableError], ([now, e]) => {
  if (now?.over || (e instanceof ApiError && e.code === "online_not_found")) noteTable(openTable.value!, false);
});

// Opened a shared link while signed out, then signed in: back to it.
watch(
  me,
  (player) => {
    if (!player) return;
    const path = takePendingPath();
    if (path) router.replace(path);
  },
  { immediate: true },
);

// The match being scored here shows on the compagnia's home page while it's played.
const stopReporting = reportLiveMatch({ signedIn: () => !!me.value, online: () => online.value });

// Whether this phone gets notifications, and the server knows its subscription.
watch(
  () => me.value?.id,
  (id) => {
    if (me.value !== undefined) refreshPush(!!id).catch(() => {});
  },
  { immediate: true },
);

/** A tapped notification, while the app is open: go to its page without reloading. */
function onWorkerMessage(e: MessageEvent) {
  if (e.data?.type === "open" && typeof e.data.url === "string") router.push(e.data.url);
}

// Matches saved offline go out when the signal comes back, when the app is
// brought to the front, and every minute while any are waiting.
function onVisible() {
  if (document.visibilityState === "visible") flush();
}
let retry: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  flush();
  window.addEventListener("online", flush);
  document.addEventListener("visibilitychange", onVisible);
  navigator.serviceWorker?.addEventListener("message", onWorkerMessage);
  retry = setInterval(() => {
    if (waiting.value) flush();
  }, 60_000);
});
onBeforeUnmount(() => {
  window.removeEventListener("online", flush);
  document.removeEventListener("visibilitychange", onVisible);
  navigator.serviceWorker?.removeEventListener("message", onWorkerMessage);
  stopReporting();
  clearInterval(retry);
});
</script>

<template>
  <header v-if="!onTable" class="topbar">
    <div class="brand">
      <RouterLink to="/" class="logo" aria-label="Maraffometro, classifica">
        <svg viewBox="0 0 64 64" width="28" height="28" aria-hidden="true">
          <rect x="10" y="6" width="44" height="52" rx="7" fill="var(--card)" stroke="currentColor" stroke-width="3.5" />
          <circle cx="32" cy="32" r="13" fill="var(--team-a)" />
          <circle cx="32" cy="32" r="6" fill="var(--gold)" />
        </svg>
        <span v-if="groups.length < 2">Maraffometro</span>
      </RouterLink>
      <!-- Only for a player in two or more compagnie: everyone else never sees the idea. -->
      <GroupSwitcher v-if="groups.length >= 2" />
    </div>
    <div class="actions">
      <span v-if="!online" class="offline" role="status">offline</span>
      <NotificationBell v-if="me" />
      <RouterLink v-if="me" to="/profile" class="me" aria-label="Il tuo profilo">
        <PlayerAvatar :player="me" :size="36" />
      </RouterLink>
      <RouterLink v-else-if="me === null" to="/login" class="btn small">Accedi</RouterLink>
    </div>
  </header>

  <RouterLink v-if="!onTable && me && openTable && table?.others" :to="`/online/${openTable}`" class="rejoin">
    <span>Sei a un tavolo online</span>
    <strong>Riconnettiti <span aria-hidden="true">→</span></strong>
  </RouterLink>

  <div v-if="!onTable && needRefresh" class="outbox update">
    <span>È pronta una nuova versione.</span>
    <button class="btn small" @click="updateServiceWorker(true)">Aggiorna</button>
  </div>

  <div v-if="!onTable && (waiting || refused)" class="outbox">
    <template v-if="waiting && !online">
      {{ waiting === 1 ? "1 partita salvata sul telefono" : `${waiting} partite salvate sul telefono` }}:
      partirà appena torni online.
    </template>
    <template v-else-if="waiting">
      {{ waiting === 1 ? "1 partita in attesa di invio" : `${waiting} partite in attesa di invio` }}
      <button class="btn small ghost" :disabled="outbox.flushing" @click="flush">Riprova</button>
    </template>
    <template v-else>
      <span>Una partita è stata rifiutata: {{ outbox.pending.find((p) => p.error)?.error }}</span>
      <button class="btn small danger" @click="outbox.drop(outbox.pending.find((p) => p.error)!.match.id)">Scarta</button>
    </template>
  </div>

  <RouterView />

  <!-- Into a match from anywhere. The leaderboard is the logo; all matches are its "Tutte →". -->
  <RouterLink
    v-if="showPlay"
    :to="live.active ? '/table' : '/new'"
    class="play"
    :class="{ live: live.active }"
    :aria-label="live.active ? 'Torna al tavolo' : 'Nuova partita'"
  >
    <svg viewBox="0 0 24 24" aria-hidden="true"><path v-if="live.active" d="M8 5v14l11-7z" /><path v-else d="M12 5v14M5 12h14" /></svg>
  </RouterLink>
</template>

<style scoped>
.topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  max-width: 640px;
  margin: 0 auto;
  padding: calc(10px + env(safe-area-inset-top)) 16px 10px;
  background: color-mix(in srgb, var(--paper) 88%, transparent);
  backdrop-filter: blur(8px);
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.logo {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  text-decoration: none;
  font-family: var(--display);
  font-weight: 800;
  font-size: 1.3rem;
  letter-spacing: -0.02em;
}
.actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
}
.me {
  display: block;
  border-radius: 50%;
}
.offline {
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--ink-2);
  color: var(--paper);
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.rejoin {
  display: grid;
  gap: 12px;
  max-width: 608px;
  margin: 8px auto 4px;
  padding: 18px 16px 16px;
  border-radius: var(--radius);
  background: var(--felt);
  color: #f4ecdd;
  text-align: center;
  text-decoration: none;
  font-weight: 600;
}
.rejoin strong {
  padding: 14px;
  border-radius: 999px;
  background: #e2b04a;
  color: #2a1f17;
  font-size: 1.25rem;
}
.outbox.update {
  background: var(--team-b-soft);
}
.outbox {
  max-width: 608px;
  margin: 4px auto 0;
  padding: 8px 8px 8px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  border-radius: var(--radius-sm);
  background: var(--gold-soft);
  font-size: 0.9rem;
  font-weight: 600;
}
@media (max-width: 640px) {
  .outbox {
    margin: 4px 16px 0;
  }
  .rejoin {
    margin: 8px 16px 4px;
  }
}
.play {
  position: fixed;
  left: 50%;
  bottom: calc(16px + env(safe-area-inset-bottom));
  z-index: 10;
  display: grid;
  place-items: center;
  width: 58px;
  height: 58px;
  border-radius: 50%;
  background: var(--team-a);
  box-shadow: 0 6px 16px -6px var(--team-a);
  border: 4px solid var(--card);
  color: #fff;
  transform: translateX(-50%);
}
.play:active {
  transform: translateX(-50%) scale(0.95);
}
.play svg {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.6;
  stroke-linecap: round;
}
.play.live {
  background: var(--team-b);
  box-shadow: 0 6px 16px -6px var(--team-b);
}
.play.live svg {
  fill: currentColor;
  stroke: none;
}
</style>
