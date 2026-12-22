<!-- "Fammi vedere l'ultima": on every phone for a few seconds, or until tapped. -->
<script setup lang="ts">
import type { PlayedCard, Seat } from "@maraffometro/shared";
import { onBeforeUnmount, watch } from "vue";
import TrickCards from "./TrickCards.vue";

const props = defineProps<{
  shown: { by: Seat; trick: readonly PlayedCard[] } | null;
  mySeat: Seat;
  names: string[];
}>();
const emit = defineEmits<{ close: [] }>();

let timer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => props.shown,
  (shown) => {
    clearTimeout(timer);
    if (shown) timer = setTimeout(() => emit("close"), 5000);
  },
  { immediate: true },
);
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <button v-if="shown" class="overlay" aria-label="Chiudi l'ultima presa" @click="emit('close')">
    <span role="status">{{ shown.by === mySeat ? "Hai chiesto" : `${names[shown.by]} chiede` }} di vedere l'ultima</span>
    <TrickCards :trick="shown.trick" :my-seat="mySeat" :names="names" />
    <small>Tocca per chiudere</small>
  </button>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  border: 0;
  background: rgba(10, 20, 16, 0.88);
  color: #f4ecdd;
  font-weight: 700;
  cursor: pointer;
}
</style>
