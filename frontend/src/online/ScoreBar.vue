<!-- The set's score and target, sets won, the trump suit and each pair's pile of tricks. -->
<script setup lang="ts">
import { teamOfSeat, type TableView } from "@maraffometro/shared";
import { computed } from "vue";
import DeckCard from "./DeckCard.vue";
import { SUIT_NAMES } from "./layout";

const props = defineProps<{ view: TableView }>();
const us = computed(() => teamOfSeat(props.view.mySeat ?? 0));
const sides = computed(() =>
  [us.value, 1 - us.value].map((team, i) => ({
    label: i === 0 ? "Noi" : "Loro",
    score: props.view.score[team]!,
    sets: props.view.setsWon[team]!,
    tricks: props.view.tricksTaken[team]!,
  })),
);
const target = computed(() => props.view.sets.at(-1)?.target ?? props.view.target);
</script>

<template>
  <header class="bar">
    <div v-for="s in sides" :key="s.label" class="side">
      <span class="label">{{ s.label }} <small>set {{ s.sets }}</small></span>
      <span class="score num">{{ s.score }}</span>
      <span class="pile" role="img" :aria-label="`Prese: ${s.tricks}`">
        <span v-if="s.tricks" class="back"><DeckCard :card="null" /></span>
        prese {{ s.tricks }}
      </span>
    </div>
    <div class="middle">
      <small>ai {{ target }}</small>
      <span v-if="view.trump" class="trump">
        <svg viewBox="0 0 40 40" aria-hidden="true"><use :href="`#s-${view.trump}`" /></svg>
        {{ SUIT_NAMES[view.trump] }}
      </span>
    </div>
  </header>
</template>

<style scoped>
.bar {
  display: flex;
  align-items: center;
  gap: 10px;
  /* The menu button sits in the top-right corner. */
  padding: 6px 52px 6px 10px;
  min-height: 52px;
  background: rgba(0, 0, 0, 0.25);
}
.side {
  display: grid;
  grid-template-columns: auto auto;
  column-gap: 6px;
  align-items: center;
}
.label {
  grid-column: 1 / -1;
  font-size: 0.72rem;
  font-weight: 700;
  white-space: nowrap;
}
.score {
  font-size: 1.4rem;
  font-weight: 700;
  line-height: 1;
}
.pile {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: 0.75rem;
}
.back {
  width: 12px;
}
.middle {
  order: 1;
  margin-left: auto;
  display: grid;
  justify-items: end;
  font-size: 0.8rem;
}
.trump {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 1px 8px;
  border-radius: 999px;
  background: #f4ecdd;
  color: #2a1f17;
  font-weight: 700;
}
.trump svg {
  width: 18px;
  height: 18px;
}
</style>
