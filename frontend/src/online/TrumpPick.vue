<!-- The player di mano names trumps. -->
<script setup lang="ts">
import { SUITS, trueCalls, type Card, type Suit, type ToTable } from "@maraffometro/shared";
import { SUIT_NAMES } from "./layout";

const props = defineProps<{ hand: readonly Card[]; busy: boolean }>();
const emit = defineEmits<{ act: [ToTable] }>();

const cricca = (suit: Suit) => trueCalls(props.hand, `${suit}_1`, suit, true).includes("maraffa");
</script>

<template>
  <div class="trumps">
    <p>Scegli la briscola</p>
    <div class="grid">
      <button v-for="s in SUITS" :key="s" class="btn" :data-suit="s" :disabled="busy" @click="emit('act', { type: 'trump', suit: s })">
        <svg viewBox="0 0 40 40" aria-hidden="true"><use :href="`#s-${s}`" /></svg>
        <span>{{ SUIT_NAMES[s] }} <small v-if="cricca(s)">hai la cricca!</small></span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.trumps {
  text-align: center;
}
p {
  margin: 0 0 8px;
  font-weight: 700;
}
.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.btn {
  min-height: 60px;
  padding: 4px 8px;
}
svg {
  width: 32px;
  height: 32px;
  flex: none;
}
small {
  display: block;
  font-size: 0.7rem;
}
</style>
