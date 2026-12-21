<!-- My side of the table: the sort toggle, the fan, and what to do with the card picked. -->
<script setup lang="ts">
import {
  playable,
  sortHand,
  suitOf,
  trueCalls,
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
const hasMaraffa = computed(() => {
  const { trump } = props.view;
  if (!trump || !leading.value || !opening.value) return false;
  return trueCalls(props.view.myHand, `${trump}_1`, trump, true).includes("maraffa");
});

const selected = ref<Card | null>(null);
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
      v-if="selected && view.phase === 'play' && view.trump"
      :key="selected"
      :hand="view.myHand"
      :card="selected"
      :trump="view.trump"
      :opening="opening"
      :leading="leading"
      :my-turn="myTurn"
      :busy="busy"
      @act="emit('act', $event)"
    />
    <button v-if="cards.length" class="sort" :aria-label="`Ordine ${order === 'asc' ? 'crescente' : 'decrescente'}: cambia`" @click="flip">
      Ordine {{ order === "asc" ? "↑" : "↓" }}
    </button>
    <HandFan v-if="cards.length" :cards="cards" :playable="canPlay" :selected="selected" @select="selected = $event" />
  </div>
</template>

<style scoped>
.hand {
  display: flex;
  flex-direction: column;
  padding: 0 6px env(safe-area-inset-bottom);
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
