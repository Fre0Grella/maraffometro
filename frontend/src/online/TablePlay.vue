<!-- The table once the match has started: from the cut to the end of a set. -->
<script setup lang="ts">
import { cutterOf, SEATS, type Seat, type TableView, type ToTable } from "@maraffometro/shared";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import PlayerAvatar from "@/components/PlayerAvatar.vue";
import type { TableConnection } from "./connection";
import CutDeck from "./CutDeck.vue";
import DealChoose from "./DealChoose.vue";
import DealThrow from "./DealThrow.vue";
import HandCount from "./HandCount.vue";
import { personAt, POSITIONS, relSeat } from "./layout";
import MyHand from "./MyHand.vue";
import ScoreBar from "./ScoreBar.vue";
import SeatBadge from "./SeatBadge.vue";
import { useTableSounds } from "./sounds";
import TableNotices from "./TableNotices.vue";
import TeaseSheet from "./TeaseSheet.vue";
import TeaseShow from "./TeaseShow.vue";
import TrickArea from "./TrickArea.vue";
import TrumpPick from "./TrumpPick.vue";

const props = defineProps<{ table: TableConnection }>();
const state = props.table.state;
useTableSounds(state);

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
  // Moments, not moves: the table answers with no view.
  if (message.type === "cutting" || message.type === "say" || message.type === "throw") return props.table.send(message);
  if (busy.value) return;
  sentAt = Date.now();
  // It answers with a moment, not with a view.
  if (message.type !== "wake") busy.value = true;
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
  if (mine.value) return "Tocca a te";
  return `Tocca a ${awaited.value}`;
});

/** Whom I'm about to tease; myself, to say something. */
const aim = ref<Seat | null>(null);
/** After a knock, I say how the cards are dealt. */
const choosing = computed(() => mine.value && view.value!.phase === "deal" && !view.value!.dealing);

const signs = (seat: Seat) => ({
  "data-seat": seat,
  person: people.value[seat]!,
  mano: view.value!.manoSeat === seat,
  dealer: view.value!.dealer === seat,
  thinking: seat !== me.value && view.value!.waitingFor.includes(seat),
  away: !state.online.includes(seat),
});
const others = computed(() => SEATS.filter((s) => s !== me.value));
</script>

<template>
  <div v-if="view && view.phase !== 'lobby'" class="table" :class="counting ? 'paper' : 'felt'">
    <ScoreBar v-if="!counting" :view="view" />

    <main>
      <HandCount v-if="counting && view.lastHand" :view="view" :my-seat="me" :people="people" :busy="busy" @act="act" />
      <DealChoose v-else-if="choosing" :dealer="view.dealer" :people="people" :busy="busy" @act="act" />
      <template v-else>
        <div class="seats" :class="{ playing: view.phase === 'play' }">
          <SeatBadge
            v-for="s in others"
            :key="s"
            :class="POSITIONS[relSeat(s, me)]"
            v-bind="signs(s)"
            :cards="view.handSizes[s]"
            :inline="view.phase === 'play' && relSeat(s, me) === 2"
            @click="aim = s"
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
          <p v-if="!view.dealing">
            {{ names[cutterOf(view.dealer)] }} ha bussato: {{ names[view.dealer] }} sceglie come dare
          </p>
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
    <div v-if="!counting" class="me">
      <SeatBadge :class="{ turn: mine }" v-bind="signs(me)" :away="false" inline @click="aim = me" />
      <button class="talk" aria-label="Dì la tua" aria-haspopup="dialog" @click="aim = me">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4c5 0 9 3 9 7s-4 7-9 7l-5 3 1-4c-3-1-5-3-5-6 0-4 4-7 9-7z" /></svg>
      </button>
      <p class="status" :class="{ mine }" aria-live="polite">{{ status }}</p>
    </div>
    <div v-else class="crew" role="group" aria-label="Al tavolo">
      <button v-for="s in SEATS" :key="s" :data-seat="s" aria-haspopup="dialog" @click="aim = s">
        <PlayerAvatar :player="people[s]!" :size="34" />
        {{ s === me ? "Dì la tua" : names[s] }}
      </button>
    </div>
    <MyHand v-if="!counting" :view="view" :my-seat="me" :busy="busy" @act="act" />

    <TeaseSheet :aim="aim" :my-seat="me" :names="names" @act="act" @close="aim = null" />
    <TeaseShow v-for="t in state.teases" :key="t.n" :tease="t" :my-seat="me" :names="names" />
  </div>
</template>

<style scoped>
.table {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-height: 0;
  width: 100%;
  max-width: 480px;
  margin: 0 auto;
  padding-bottom: env(safe-area-inset-bottom);
  overflow: hidden;
}
.felt {
  background: var(--felt);
  color: #f4ecdd;
}
/* The count is the scorekeeper's page. */
.paper {
  background: var(--paper);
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
.talk {
  display: grid;
  place-items: center;
  width: 40px;
  height: 36px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
}
.talk svg {
  width: 24px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linejoin: round;
}
.crew {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  padding: 6px 8px;
  border-top: 1px solid var(--line);
}
.crew button {
  display: grid;
  justify-items: center;
  gap: 2px;
  overflow: hidden;
  padding: 0;
  border: 0;
  background: none;
  font-size: 0.8rem;
  font-weight: 700;
  white-space: nowrap;
  text-overflow: ellipsis;
  cursor: pointer;
}
.status {
  margin: 0;
  font-size: 0.9rem;
}
.status.mine {
  padding: 4px 16px;
  border-radius: 999px;
  background: #ffd56b;
  color: #2a1f17;
  font-size: 1.05rem;
  font-weight: 800;
  animation: mine 0.45s ease-out;
}
@keyframes mine {
  from {
    transform: scale(0.6);
  }
  60% {
    transform: scale(1.15);
  }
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
