<!-- A trick on the table: each card in front of whoever played it, with what they called. -->
<script setup lang="ts">
import { winningCard, type PlayedCard, type Seat, type Suit } from "@maraffometro/shared";
import { computed, ref, watch } from "vue";
import DeckCard from "./DeckCard.vue";
import { callsText, cardName, POSITIONS, relSeat } from "./layout";

const props = defineProps<{
  trick: readonly PlayedCard[];
  trump: Suit;
  mySeat: Seat;
  /** By seat. */
  names: string[];
}>();

/** The card taking the trick so far. */
const taking = computed(() => (props.trick.length ? winningCard(props.trick.map((p) => p.card), props.trump) : -1));

/** Where the trick goes when it's gathered: to whoever took it. */
const to = ref<(typeof POSITIONS)[number]>("bottom");
watch(
  () => props.trick.length === 4 && props.trick[taking.value]!.seat,
  (seat) => {
    if (seat !== false) to.value = POSITIONS[relSeat(seat, props.mySeat)];
  },
  { immediate: true },
);
</script>

<template>
  <TransitionGroup tag="ul" name="take" class="trick" :class="`to-${to}`">
    <li v-for="(p, i) in trick" :key="p.card" :class="[POSITIONS[relSeat(p.seat, mySeat)], { taking: i === taking }, ...p.calls]">
      <span role="img" :aria-label="`${names[p.seat]}: ${cardName(p.card)}${i === taking ? ', sta prendendo' : ''}`"><DeckCard :card="p.card" /></span>
      <span v-if="p.calls.length" class="calls">{{ callsText(p.calls) }}</span>
    </li>
  </TransitionGroup>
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
  animation: land 0.28s ease-out;
}
li > span:first-child {
  display: block;
  border-radius: 5px;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.taking {
  z-index: 1;
}
.taking > span:first-child {
  transform: scale(1.1);
  box-shadow: 0 0 0 3px #ffd56b, 0 0 18px 2px rgba(255, 213, 107, 0.55);
}
.top {
  --y: -110px;
  top: 0;
  left: 64px;
}
.bottom {
  --y: 110px;
  bottom: 0;
  left: 64px;
}
.left {
  --x: -110px;
  top: 42px;
  left: 6px;
}
.right {
  --x: 110px;
  top: 42px;
  right: 6px;
}
.calls {
  position: absolute;
  left: 50%;
  bottom: 2px;
  z-index: 2;
  transform: translateX(-50%);
  width: max-content;
  max-width: 104px;
  padding: 2px 8px;
  border-radius: 8px;
  background: #e2b04a;
  color: #2a1f17;
  font-size: 0.82rem;
  font-weight: 800;
  line-height: 1.2;
  text-align: center;
  animation: say 0.7s ease-out;
}
/* The calls are gestures too: the card slides in, flies in, or lands with a knock. */
.striscio {
  animation: slide 0.75s ease-out;
}
.volo {
  animation: fly 0.65s ease-out;
}
.busso {
  animation: knock 0.6s ease-out;
}
.to-bottom {
  --ty: 170px;
}
.to-top {
  --ty: -150px;
}
.to-left {
  --tx: -150px;
}
.to-right {
  --tx: 150px;
}
.take-leave-active {
  transition: transform 0.35s ease-in, opacity 0.35s ease-in;
}
.take-leave-to {
  opacity: 0;
  transform: translate(var(--tx, 0), var(--ty, 0)) scale(0.5);
}
@keyframes land {
  from {
    opacity: 0;
    transform: translate(var(--x, 0), var(--y, 0)) rotate(14deg);
  }
}
@keyframes slide {
  from {
    transform: translate(var(--x, 0), var(--y, 0));
  }
}
@keyframes fly {
  from {
    opacity: 0;
    transform: translate(var(--x, 0), var(--y, 0)) scale(2.2) rotate(-200deg);
  }
}
@keyframes knock {
  from {
    transform: translate(var(--x, 0), var(--y, 0)) scale(1.3);
  }
  35%,
  65%,
  to {
    transform: none;
  }
  50%,
  80% {
    transform: translateY(-7px) scale(1.06);
  }
}
@keyframes say {
  from {
    opacity: 0;
    transform: translateX(-50%) scale(0.4);
  }
  40%,
  70% {
    opacity: 1;
    transform: translateX(-50%) scale(1.7);
  }
}
</style>
