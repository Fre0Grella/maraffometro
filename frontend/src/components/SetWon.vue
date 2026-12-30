<script setup lang="ts">
import { SET_TARGETS, type PlayerDTO, type SetTarget, type Team } from "@maraffometro/shared";
import { pairName } from "@/composables/pairName";

/** The set is over: who won it, and whether to play another. More choices go in the slot. */
defineProps<{
  number: number;
  winner: Team;
  players: readonly Pick<PlayerDTO, "name" | "emoji" | "color">[];
  score: readonly [number, number];
  setsWon: readonly [number, number];
  /** The target someone has already proposed: it stands out from the others. */
  proposed?: SetTarget;
  disabled?: boolean;
}>();
defineEmits<{ next: [SetTarget]; finish: [] }>();
</script>

<template>
  <section class="set-over card" :class="`t${winner}`">
    <p class="eyebrow">Set {{ number }} vinto da</p>
    <h2>{{ pairName(players, winner) }}</h2>
    <p class="final num">{{ score[0] }}–{{ score[1] }}</p>
    <p class="muted">Set {{ setsWon[0] }}–{{ setsWon[1] }}. <slot name="ask">Si continua?</slot></p>
    <div class="next">
      <button
        v-for="t in SET_TARGETS"
        :key="t"
        class="btn"
        :class="{ ghost: proposed && t !== proposed }"
        :disabled="disabled"
        @click="$emit('next', t)"
      >
        <slot name="target" :target="t">Set a {{ t }}</slot>
      </button>
    </div>
    <button class="btn block finish" :disabled="disabled" @click="$emit('finish')">Fine partita</button>
    <slot />
  </section>
</template>

<style scoped>
.set-over {
  margin-top: 16px;
  padding: 20px 16px;
  text-align: center;
  display: grid;
  gap: 8px;
}
.set-over.t0 {
  border-color: var(--team-a);
}
.set-over.t1 {
  border-color: var(--team-b);
}
.eyebrow {
  margin: 0;
  font-size: 0.75rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--ink-2);
}
.set-over h2 {
  font-size: 1.6rem;
}
.set-over.t0 h2 {
  color: var(--team-a);
}
.set-over.t1 h2 {
  color: var(--team-b);
}
.final {
  margin: 0;
  font-size: 2.4rem;
  font-weight: 800;
}
.set-over p {
  margin: 0;
}
.next {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-top: 6px;
}
.next .btn {
  padding: 0 8px;
}
.finish {
  background: var(--gold);
  border-color: var(--gold);
  color: #2a1f17;
}
</style>
