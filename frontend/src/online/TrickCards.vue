<!-- A trick on the table: each card in front of whoever played it, with what they called. -->
<script setup lang="ts">
import type { PlayedCard, Seat } from "@maraffometro/shared";
import DeckCard from "./DeckCard.vue";
import { CALL_NAMES, cardName, POSITIONS, relSeat } from "./layout";

defineProps<{
  trick: readonly PlayedCard[];
  mySeat: Seat;
  /** By seat. */
  names: string[];
}>();

const said = (p: PlayedCard) => p.calls.map((c) => CALL_NAMES[c]).join(" · ");
</script>

<template>
  <ul class="trick">
    <li v-for="p in trick" :key="p.card" :class="POSITIONS[relSeat(p.seat, mySeat)]">
      <span role="img" :aria-label="`${names[p.seat]}: ${cardName(p.card)}`"><DeckCard :card="p.card" /></span>
      <span v-if="p.calls.length" class="calls">{{ said(p) }}</span>
    </li>
  </ul>
</template>

<style scoped>
.trick {
  position: relative;
  width: 176px;
  height: 172px;
  margin: 0 auto;
  padding: 0;
  list-style: none;
}
li {
  position: absolute;
  width: 48px;
  animation: land 0.25s ease;
}
li > span:first-child {
  display: block;
}
.top {
  top: 0;
  left: 64px;
}
.bottom {
  bottom: 0;
  left: 64px;
}
.left {
  top: 42px;
  left: 6px;
}
.right {
  top: 42px;
  right: 6px;
}
.calls {
  position: absolute;
  left: 50%;
  bottom: 2px;
  z-index: 1;
  transform: translateX(-50%);
  width: max-content;
  max-width: 86px;
  padding: 1px 6px;
  border-radius: 8px;
  background: #e2b04a;
  color: #2a1f17;
  font-size: 0.72rem;
  font-weight: 800;
  line-height: 1.2;
  text-align: center;
}
@keyframes land {
  from {
    opacity: 0;
    transform: scale(1.15);
  }
}
</style>
