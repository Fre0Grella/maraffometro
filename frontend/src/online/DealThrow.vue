<!-- The dealer throws the batches, one swipe or tap each, or all in a row. -->
<script setup lang="ts">
import { recipientOf, type Dealing, type Seat, type ToTable } from "@maraffometro/shared";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import DeckCard from "./DeckCard.vue";

const props = defineProps<{
  dealing: Dealing;
  thrown: number;
  mySeat: Seat;
  /** By seat. */
  names: string[];
  mine: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{ act: [ToTable] }>();

const DELAY_MS = 250;
const next = computed(() => recipientOf(props.dealing, props.thrown));
const size = computed(() => props.dealing.batches[Math.floor(props.thrown / 4)]);
const to = computed(() => (next.value === props.mySeat ? "te" : props.names[next.value]));
const throwOne = () => emit("act", { type: "throw_batch" });

let start: { x: number; y: number } | null = null;
let swiped = false;
function down(e: PointerEvent) {
  start = { x: e.clientX, y: e.clientY };
  swiped = false;
  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
}
function up(e: PointerEvent) {
  if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 24) {
    swiped = true;
    throwOne();
  }
  start = null;
}
/** A tap or the keyboard; a mouse swipe also ends in a click, already counted. */
function click() {
  if (!swiped) throwOne();
  swiped = false;
}

// Each batch waits for the view that shows the one before it.
const all = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => props.thrown,
  () => {
    if (all.value) timer = setTimeout(throwOne, DELAY_MS);
  },
);
onBeforeUnmount(() => clearTimeout(timer));
function throwAll() {
  all.value = true;
  throwOne();
}
</script>

<template>
  <div class="throw">
    <p>{{ size }} {{ size === 1 ? "carta" : "carte" }} a {{ to }}</p>
    <template v-if="mine">
      <button class="deck" :disabled="busy" aria-label="Dai la mandata" @pointerdown="down" @pointerup="up" @click="click">
        <DeckCard :card="null" />
      </button>
      <button class="btn small ghost" :disabled="busy" @click="throwAll">Dai tutte</button>
    </template>
  </div>
</template>

<style scoped>
.throw {
  display: grid;
  justify-items: center;
  gap: 8px;
}
p {
  margin: 0;
  font-weight: 700;
}
.deck {
  width: 72px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  touch-action: none;
  box-shadow: 0 6px 0 -2px #d9cbb3, 0 10px 14px rgba(0, 0, 0, 0.4);
  border-radius: 6px;
}
</style>
