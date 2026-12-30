<!-- The middle of the table while playing: the trick, taking it, and showing the last one. -->
<script setup lang="ts">
import type { Seat, TableView, ToTable } from "@maraffometro/shared";
import { computed, ref } from "vue";
import LastTrick from "./LastTrick.vue";
import TrickCards from "./TrickCards.vue";

const props = defineProps<{ view: TableView; mySeat: Seat; names: string[]; busy: boolean }>();
const emit = defineEmits<{ act: [ToTable] }>();

const full = computed(() => props.view.trick.length === 4);
const taker = computed(() => props.view.waitingFor[0]!);
const mine = computed(() => full.value && taker.value === props.mySeat);
const looking = ref(false);
const collect = () => emit("act", { type: "collect" });

let startY: number | null = null;
function down(e: PointerEvent) {
  if (!mine.value) return;
  startY = e.clientY;
  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
}
function up(e: PointerEvent) {
  if (mine.value && startY !== null && e.clientY - startY > 40 && !props.busy) collect();
  startY = null;
}
</script>

<template>
  <div class="area">
    <div :class="{ takeable: mine }" @pointerdown="down" @pointerup="up">
      <TrickCards :trick="view.trick" :trump="view.trump!" :my-seat="mySeat" :names="names" />
    </div>
    <div class="row">
      <button v-if="mine" class="btn small" :disabled="busy" @click="collect">Prendi</button>
      <p v-else-if="full">Prende {{ names[taker] }}</p>
      <button v-if="view.lastTrick" class="btn small ghost" @click="looking = true">Vedi l'ultima</button>
    </div>
    <LastTrick
      v-if="looking && view.lastTrick"
      :trick="view.lastTrick"
      :trump="view.trump!"
      :my-seat="mySeat"
      :names="names"
      @close="looking = false"
    />
  </div>
</template>

<style scoped>
.area {
  display: grid;
  justify-items: center;
  gap: 6px;
}
.takeable {
  cursor: grab;
  touch-action: none;
}
.row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: max-content;
  max-width: 100%;
}
p {
  margin: 0;
  font-weight: 700;
}
</style>
