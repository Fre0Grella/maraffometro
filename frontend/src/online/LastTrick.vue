<!-- The last trick, for me only: nobody else knows I looked. -->
<script setup lang="ts">
import type { PlayedCard, Seat, Suit } from "@maraffometro/shared";
import TrickCards from "./TrickCards.vue";

defineProps<{ trick: readonly PlayedCard[]; trump: Suit; mySeat: Seat; names: string[] }>();
defineEmits<{ close: [] }>();
</script>

<template>
  <button class="overlay" aria-label="Chiudi l'ultima presa" @click="$emit('close')">
    <span role="status">L'ultima presa</span>
    <TrickCards :trick="trick" :trump="trump" :my-seat="mySeat" :names="names" />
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
