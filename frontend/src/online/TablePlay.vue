<!-- The table once the match has started: from the cut to the end of a set. -->
<script setup lang="ts">
import { cutterOf, SEATS, type Seat, type TableView, type ToTable } from "@maraffometro/shared";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import type { TableConnection } from "./connection";
import CutDeck from "./CutDeck.vue";
import DealChoose from "./DealChoose.vue";
import DealThrow from "./DealThrow.vue";
import HandCount from "./HandCount.vue";
import LastTrick from "./LastTrick.vue";
import { personAt, POSITIONS, relSeat } from "./layout";
import MyHand from "./MyHand.vue";
import ScoreBar from "./ScoreBar.vue";
import SeatBadge from "./SeatBadge.vue";
import TableNotices from "./TableNotices.vue";
import TrickArea from "./TrickArea.vue";
import TrumpPick from "./TrumpPick.vue";

const props = defineProps<{ table: TableConnection }>();
const state = props.table.state;

const view = computed(() => state.view as TableView | null);
const me = computed<Seat>(() => view.value?.mySeat ?? 0);
const people = computed(() => SEATS.map((s) => personAt(view.value!, state.players, s)));
const names = computed(() => people.value.map((p) => p.name));
const counting = computed(() => view.value?.phase === "count" || view.value?.phase === "set_over");
const mine = computed(() => !!view.value?.waitingFor.includes(me.value));
const awaited = computed(() => names.value[view.value?.waitingFor[0] ?? 0]);

// An action is only done when the next view says so: nothing else is sent meanwhile.
const busy = ref(false);
const refused = ref(false);
let sentAt = 0;
let refusedTimer: ReturnType<typeof setTimeout> | undefined;
function act(message: ToTable) {
  if (message.type === "cutting") return props.table.send(message);
  if (busy.value) return;
  sentAt = Date.now();
  // These two answer with a moment, not with a view.
  if (message.type !== "wake" && message.type !== "show_last_trick") busy.value = true;
  props.table.send(message);
}
watch(
  () => state.view,
  () => (busy.value = false),
);
watch(
  () => state.refusal?.n,
  () => {
    busy.value = false;
    if (Date.now() - sentAt > 5000) return;
    refused.value = true;
    clearTimeout(refusedTimer);
    refusedTimer = setTimeout(() => (refused.value = false), 2500);
  },
);
onBeforeUnmount(() => clearTimeout(refusedTimer));

const status = computed(() => {
  const v = view.value!;
  if (v.phase === "set_over") return mine.value ? "Set finito: decidi" : "Set finito";
  if (v.phase === "ended") return "Partita finita";
  if (mine.value) return "Tocca a te";
  return `Tocca a ${awaited.value}`;
});

const signs = (seat: Seat) => ({
  person: people.value[seat]!,
  mano: view.value!.manoSeat === seat,
  dealer: view.value!.dealer === seat,
  thinking: seat !== me.value && view.value!.waitingFor.includes(seat),
  away: !state.online.includes(seat),
});
const others = computed(() => SEATS.filter((s) => s !== me.value));
</script>

<template>
  <div v-if="view && view.phase !== 'lobby'" class="felt">
    <ScoreBar :view="view" />

    <main>
      <HandCount v-if="counting && view.lastHand" :view="view" :my-seat="me" :names="names" :busy="busy" @act="act" />
      <template v-else>
        <div class="seats" :class="{ playing: view.phase === 'play' }">
          <SeatBadge
            v-for="s in others"
            :key="s"
            :class="POSITIONS[relSeat(s, me)]"
            v-bind="signs(s)"
            :cards="view.handSizes[s]"
            :inline="view.phase === 'play' && relSeat(s, me) === 2"
          />
          <div v-if="view.phase === 'play'" class="centre">
            <TrickArea :view="view" :my-seat="me" :names="names" :busy="busy" @act="act" />
          </div>
        </div>

        <CutDeck
          v-if="view.phase === 'cut'"
          :mine="mine"
          :name="names[cutterOf(view.dealer)]!"
          :cutting-at="state.cuttingAt"
          :busy="busy"
          @act="act"
        />
        <template v-else-if="view.phase === 'deal'">
          <template v-if="!view.dealing">
            <DealChoose v-if="mine" :dealer="view.dealer" :names="names" :busy="busy" @act="act" />
            <p v-else>
              {{ names[cutterOf(view.dealer)] }} ha bussato: {{ names[view.dealer] }} sceglie come dare
            </p>
          </template>
          <DealThrow
            v-else
            :dealing="view.dealing"
            :thrown="view.thrown"
            :my-seat="me"
            :names="names"
            :mine="mine"
            :busy="busy"
            @act="act"
          />
        </template>
        <template v-else-if="view.phase === 'trumps'">
          <TrumpPick v-if="mine" :hand="view.myHand" :busy="busy" @act="act" />
          <p v-else>{{ awaited }} sta scegliendo la briscola</p>
        </template>
      </template>
    </main>

    <TableNotices :state="state" :my-seat="me" :names="names" :refused="refused" @act="act" />
    <div class="me">
      <SeatBadge v-bind="signs(me)" :away="false" inline />
      <p class="status" :class="{ mine }" aria-live="polite">{{ status }}</p>
    </div>
    <MyHand v-if="!counting" :view="view" :my-seat="me" :busy="busy" @act="act" />

    <LastTrick :shown="state.lastTrick" :my-seat="me" :names="names" @close="table.dismissLastTrick()" />
  </div>
</template>

<style scoped>
.felt {
  display: flex;
  flex-direction: column;
  gap: 4px;
  height: 100dvh;
  max-width: 480px;
  margin: 0 auto;
  overflow: hidden;
  background: var(--felt);
  color: #f4ecdd;
}
/* On a wide screen the felt carries on around the table. */
@media (min-width: 481px) {
  .felt {
    box-shadow: 0 0 0 100vmax var(--felt);
    clip-path: inset(0 -100vmax);
  }
}
main {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  justify-content: safe center;
  gap: 8px;
  padding: 4px 8px;
}
main p {
  text-align: center;
}
.seats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-areas: "left top right";
  align-items: center;
  justify-items: center;
  gap: 2px;
}
.seats.playing {
  grid-template-columns: minmax(0, 1fr) 176px minmax(0, 1fr);
  grid-template-areas: "top top top" "left centre right";
}
.top {
  grid-area: top;
}
.left {
  grid-area: left;
}
.right {
  grid-area: right;
}
.centre {
  grid-area: centre;
}
.me {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 12px;
}
.status {
  margin: 0;
  font-size: 0.9rem;
}
.status.mine {
  color: #ffd56b;
  font-weight: 800;
}

/* The app's buttons are drawn for cream paper: on the felt they turn light. */
.felt :deep(.btn) {
  background: #f4ecdd;
  border-color: #f4ecdd;
  color: #2a1f17;
}
.felt :deep(.btn.ghost) {
  background: transparent;
  color: #f4ecdd;
}
.felt :deep(.panel) {
  padding: 12px;
  border-radius: var(--radius);
  background: rgba(0, 0, 0, 0.25);
}
.felt :deep(.chip) {
  min-height: 40px;
  padding: 0 12px;
  border: 1.5px solid rgba(244, 236, 221, 0.6);
  border-radius: 999px;
  background: transparent;
  color: #f4ecdd;
  font-weight: 700;
  cursor: pointer;
}
.felt :deep(.chip[aria-pressed="true"]) {
  background: #e2b04a;
  border-color: #e2b04a;
  color: #2a1f17;
}
.felt :deep(.chip:disabled) {
  opacity: 0.35;
  cursor: not-allowed;
}
</style>
