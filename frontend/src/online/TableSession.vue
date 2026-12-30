<!-- One table's socket, and whatever surrounds the cards: lobby, result, pause, menu. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useQueryClient } from "@tanstack/vue-query";
import { invalidateResults, keys } from "@/api/queries";
import BottomSheet from "@/components/BottomSheet.vue";
import { noteTable } from "@/composables/openTable";
import { useWakeLock } from "@/composables/wakeLock";
import ChatButton from "./ChatButton.vue";
import { useTable } from "./connection";
import EndVote from "./EndVote.vue";
import { muted, toggleMuted } from "./sounds";
import TableLobby from "./TableLobby.vue";
import TablePaused from "./TablePaused.vue";
import TablePlay from "./TablePlay.vue";
import TableResult from "./TableResult.vue";

const props = defineProps<{ id: string }>();
const table = useTable(props.id);
useWakeLock();
const { state } = table;
const view = computed(() => state.view);
const playing = computed(() => !!view.value && view.value.phase !== "lobby" && view.value.phase !== "ended");

/** The others asking to end the match early. */
const enders = computed(() => (view.value?.wantEnd ?? []).filter((s) => s !== view.value?.mySeat));
const endersText = computed(() => {
  const [first] = enders.value;
  if (first === undefined) return "";
  if (enders.value.length > 1) return `${enders.value.length} vogliono chiudere`;
  return `${state.players[view.value!.seats[first]!]?.name} vuole chiudere`;
});

// The way back from the rest of the app, until the match is over or the seat is lost.
watch([view, () => state.status], ([v, status]) => {
  if (status === "closed") noteTable(props.id, false);
  else if (v) noteTable(props.id, v.mySeat !== null && v.phase !== "ended");
});

const menu = ref(false);
const seated = computed(() => view.value?.mySeat != null);
const chatReadAt = ref("");
watch(
  () => !playing.value || !!view.value?.paused,
  (hide) => {
    if (hide) menu.value = false;
  },
);
function leave() {
  table.send({ type: "pause" });
  menu.value = false;
}

const qc = useQueryClient();
// The line dropped: perhaps the table is gone, and the page should say so instead of retrying for ever.
watch(
  () => state.status,
  (status) => {
    if (status === "connecting") void qc.invalidateQueries({ queryKey: keys.online(props.id) });
  },
);

// Leaving: the rest of the app asks again who is at the table.
onBeforeUnmount(() => void qc.invalidateQueries({ queryKey: keys.online(props.id) }));

// Recorded: the leaderboard, the history and the rest have changed.
watch(
  () => state.recorded,
  (recorded) => {
    if (recorded) invalidateResults(qc);
  },
);
</script>

<template>
  <main v-if="state.status === 'closed'" class="page away">
    <h1>La partita è già cominciata</h1>
    <RouterLink to="/" class="btn">Vai alla home</RouterLink>
  </main>
  <p v-else-if="!view" class="page muted away" role="status">Arrivo al tavolo…</p>

  <template v-else>
    <p v-if="state.status === 'connecting'" class="reconnect" role="status">Riconnessione…</p>

    <div class="session" :class="{ playing }" :inert="!!view.paused" @contextmenu="playing && $event.preventDefault()">
      <nav class="bar" aria-label="Tavolo">
        <RouterLink to="/" class="home muted">← Home</RouterLink>
        <template v-if="playing">
          <button v-if="endersText" class="pill" @click="menu = true">{{ endersText }}</button>
          <button class="icon-btn" aria-label="Suoni" :aria-pressed="!muted" @click="toggleMuted">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9v6h4l5 4V5L8 9z" />
              <path :d="muted ? 'm17 9 5 6m0-6-5 6' : 'M16.5 9c1.6 1.8 1.6 4.2 0 6M19 6.5c3 3.3 3 7.7 0 11'" />
            </svg>
          </button>
        </template>
        <ChatButton v-if="seated" v-model:read-at="chatReadAt" :table="table" />
        <template v-if="playing">
          <button class="icon-btn" aria-label="Menu della partita" aria-haspopup="dialog" @click="menu = true">⋯</button>
        </template>
      </nav>
      <TableLobby v-if="view.phase === 'lobby'" :table="table" />
      <TableResult v-else-if="view.phase === 'ended'" :table="table" />
      <TablePlay v-else :table="table" />
    </div>

    <TablePaused v-if="view.paused" :table="table">
      <ChatButton v-model:read-at="chatReadAt" :table="table" />
    </TablePaused>

    <BottomSheet :open="menu" title="La partita" @close="menu = false">
      <div class="menu">
        <button class="btn block" @click="leave">Devo andare</button>
        <p class="muted">La partita resta in pausa, con le carte come sono: la riprendete quando ci siete tutti.</p>
        <EndVote :table="table" />
      </div>
    </BottomSheet>
  </template>
</template>

<style scoped>
.away {
  display: grid;
  gap: 14px;
  justify-items: center;
  padding-top: 40px;
  text-align: center;
}
.session {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto 1fr;
  min-height: 100dvh;
}
/* A grid item with auto margins shrinks to its content. */
.session > :deep(.page) {
  width: 100%;
}
/* While playing nothing scrolls: the table fills what the bar leaves, on felt from edge to edge. */
.session.playing {
  height: 100dvh;
  background: var(--felt);
  /* A long press is for the cards: no selecting, no callout, no double-tap zoom. */
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  touch-action: manipulation;
}
.playing .home {
  color: #f4ecdd;
}
.bar {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: env(safe-area-inset-top) 12px 0;
}
.home {
  margin-right: auto;
  font-weight: 600;
  text-decoration: none;
}
.pill {
  min-height: 32px;
  overflow: hidden;
  padding: 0 12px;
  border: 1px solid var(--gold);
  border-radius: 999px;
  background: var(--gold-soft);
  font-size: 0.85rem;
  font-weight: 700;
  white-space: nowrap;
  text-overflow: ellipsis;
  cursor: pointer;
}
.reconnect {
  position: fixed;
  top: calc(6px + env(safe-area-inset-top));
  left: 50%;
  z-index: 45;
  margin: 0;
  padding: 4px 14px;
  transform: translateX(-50%);
  border-radius: 999px;
  background: var(--ink);
  color: var(--paper);
  font-size: 0.85rem;
  font-weight: 700;
  pointer-events: none;
}
.menu {
  display: grid;
  gap: 10px;
}
.menu p {
  margin: 0 0 8px;
  font-size: 0.9rem;
}
</style>
