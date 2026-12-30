<script setup lang="ts">
import { seatsOfTeam, type PlayerDTO, type Team } from "@maraffometro/shared";
import { pairName } from "@/composables/pairName";
import PlayerAvatar from "./PlayerAvatar.vue";

/** The set's score, one card per team. */
defineProps<{
  /** By seat. */
  players: readonly Pick<PlayerDTO, "name" | "emoji" | "color">[];
  score: readonly [number, number];
  target: number;
  /** The team di mano, marked; null for neither. */
  manoTeam: Team | null;
  /** What the hand just played brought each team. */
  added?: readonly [number, number];
}>();
</script>

<template>
  <section class="board">
    <div v-for="t in [0, 1] as Team[]" :key="t" class="side" :class="[`t${t}`, { mano: manoTeam === t }]">
      <div class="players">
        <PlayerAvatar v-for="seat in seatsOfTeam(t)" :key="seat" :player="players[seat]!" :size="28" />
      </div>
      <div class="names">{{ pairName(players, t) }}</div>
      <div class="score num" aria-live="polite">
        {{ score[t] }}<span v-if="added" class="added">+{{ added[t] }}</span>
      </div>
      <div class="bar-track" aria-hidden="true">
        <div class="bar-fill" :style="{ width: `${Math.min(100, (score[t] / target) * 100)}%` }" />
      </div>
      <div class="to-go muted">
        {{ score[t] >= target ? "arrivati" : `ne mancano ${target - score[t]}` }}
      </div>
    </div>
  </section>
</template>

<style scoped>
.board {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.side {
  position: relative;
  display: grid;
  gap: 2px;
  padding: 12px 12px 10px;
  border-radius: var(--radius);
  border: 2px solid transparent;
  background: var(--card);
  box-shadow: var(--shadow);
}
.t0.side {
  --tc: var(--team-a);
  --ts: var(--team-a-soft);
}
.t1.side {
  --tc: var(--team-b);
  --ts: var(--team-b-soft);
}
.side.mano {
  border-color: var(--tc);
  background: var(--ts);
}
.side.mano::after {
  content: "di mano";
  position: absolute;
  top: -9px;
  right: 10px;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--tc);
  color: #fff;
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.players {
  display: flex;
}
.players > :last-child {
  margin-left: -6px;
}
.names {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--tc);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.score {
  font-size: clamp(3.2rem, 17vw, 4.6rem);
  font-weight: 800;
  line-height: 1;
  margin: 4px 0 6px;
}
.added {
  margin-left: 8px;
  color: var(--tc);
  font-size: 0.42em;
  vertical-align: 0.7em;
}
.bar-track {
  height: 6px;
  border-radius: 999px;
  background: var(--paper-2);
  overflow: hidden;
}
.bar-fill {
  height: 100%;
  background: var(--tc);
  transition: width 0.3s ease;
}
.to-go {
  font-size: 0.75rem;
  margin-top: 2px;
}
</style>
