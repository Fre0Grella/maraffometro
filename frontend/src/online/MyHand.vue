<!-- My side of the table: the sort toggle, the fan, and what to do with the card picked. -->
<script setup lang="ts">
import {
  playable,
  sortHand,
  suitOf,
  trueCalls,
  type Call,
  type Card,
  type Seat,
  type TableView,
  type ToTable,
} from "@maraffometro/shared";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { readStored, writeStored } from "@/composables/storage";
import HandFan from "./HandFan.vue";
import PlayBar from "./PlayBar.vue";

const props = defineProps<{ view: TableView; mySeat: Seat; busy: boolean }>();
const emit = defineEmits<{ act: [ToTable] }>();

const KEY = "online-sort";
const order = ref<"asc" | "desc">(readStored(KEY) === "desc" ? "desc" : "asc");
function flip() {
  order.value = order.value === "asc" ? "desc" : "asc";
  writeStored(KEY, order.value);
}
const cards = computed(() => sortHand(props.view.myHand, order.value));

const full = computed(() => props.view.trick.length === 4);
/** The suit to follow; a full trick is as good as gathered. */
const led = computed(() => {
  const first = props.view.phase === "play" && !full.value ? props.view.trick[0] : undefined;
  return first ? suitOf(first.card) : null;
});
const canPlay = computed(() => playable(cards.value, led.value));

const myTurn = computed(() => props.view.phase === "play" && !full.value && props.view.waitingFor.includes(props.mySeat));
const opening = computed(() => props.view.tricksTaken[0] + props.view.tricksTaken[1] === 0);
const leading = computed(() => myTurn.value && props.view.trick.length === 0);
const hasMaraffa = computed(() => !!props.view.trump && possible(`${props.view.trump}_1`).includes("maraffa"));

const selected = ref<Card | null>(null);
const calls = ref<Call[]>([]);
watch(selected, () => (calls.value = []));
const possible = (card: Card) =>
  leading.value && props.view.trump ? trueCalls(props.view.myHand, card, props.view.trump, opening.value) : [];
function play(card: Card) {
  emit("act", { type: "play", card, calls: calls.value });
}
/** Thrown with the finger; but three points must not be lost to a quick gesture. */
function thrown(card: Card) {
  if (card !== selected.value) calls.value = [];
  if (possible(card).includes("maraffa") && !calls.value.includes("maraffa")) selected.value = card;
  else play(card);
}
watch(canPlay, (now) => {
  if (selected.value && !now.includes(selected.value)) selected.value = null;
});

/** Pressing anywhere but the hand puts the card down. */
function outside(e: Event) {
  if (!(e.target as Element).closest?.("[data-hand]")) selected.value = null;
}
onMounted(() => document.addEventListener("pointerdown", outside));
onBeforeUnmount(() => document.removeEventListener("pointerdown", outside));
</script>

<template>
  <div data-hand class="hand">
    <p v-if="hasMaraffa" class="maraffa" role="status">Hai la maraffa! Gioca l'asso di briscola e dichiarala: +3.</p>
    <PlayBar
      v-if="selected && view.phase === 'play'"
      v-model="calls"
      :possible="possible(selected)"
      :my-turn="myTurn"
      :busy="busy"
      @play="play(selected)"
    />
    <button v-if="cards.length" class="sort" :aria-label="`Ordine ${order === 'asc' ? 'crescente' : 'decrescente'}: cambia`" @click="flip">
      Ordine {{ order === "asc" ? "↑" : "↓" }}
    </button>
    <HandFan
      v-if="cards.length"
      :cards="cards"
      :playable="canPlay"
      :selected="selected"
      :can-throw="myTurn"
      :busy="busy"
      @select="selected = $event"
      @throw="thrown"
    />
  </div>
</template>

<style scoped>
.hand {
  display: flex;
  flex-direction: column;
  padding: 0 6px;
}
.maraffa {
  margin: 0 0 6px;
  padding: 4px 8px;
  border-radius: 10px;
  background: #e2b04a;
  color: #2a1f17;
  font-weight: 700;
  font-size: 0.85rem;
  text-align: center;
}
.sort {
  align-self: flex-end;
  min-height: 32px;
  margin: 4px 0 -30px;
  padding: 0 10px;
  z-index: 11;
  border: 1px solid rgba(244, 236, 221, 0.5);
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.3);
  color: #f4ecdd;
  font-size: 0.8rem;
  cursor: pointer;
}
</style>
