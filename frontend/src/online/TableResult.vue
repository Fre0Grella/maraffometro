<!-- The match is over: sets won, each set's score, and the way to the history. -->
<script setup lang="ts">
import { computed } from "vue";
import { pairsOf, scoreSet, type Team } from "@maraffometro/shared";
import PlayerChip from "@/components/PlayerChip.vue";
import type { TableConnection } from "./connection";

const props = defineProps<{ table: TableConnection }>();
const view = computed(() => props.table.state.view!);
const teams = computed(() =>
  pairsOf(view.value.seats).map((ids, i) => ({
    t: i as Team,
    players: ids.flatMap((id) => (id && props.table.state.players[id]) || []),
  })),
);
const sets = computed(() => view.value.sets.map((s) => ({ target: s.target, ...scoreSet(s) })));
const winner = computed(() => {
  const [a, b] = view.value.setsWon;
  return a === b ? "Pareggio" : `Vince la coppia ${a > b ? "A" : "B"}`;
});
</script>

<template>
  <section class="page">
    <h1>{{ view.startedAt ? "Partita finita" : "Tavolo chiuso" }}</h1>

    <template v-if="sets.length">
      <div class="result card">
        <div v-for="team in teams" :key="team.t" class="team">
          <div class="players">
            <span :class="team.t ? 'team-b' : 'team-a'">Coppia {{ team.t ? "B" : "A" }}</span>
            <PlayerChip v-for="p in team.players" :key="p.id" :player="p" />
          </div>
          <span class="num won">{{ view.setsWon[team.t] }}</span>
        </div>
        <p><strong>{{ winner }}</strong></p>
      </div>

      <h2 class="section-title">Set</h2>
      <ol class="sets">
        <li v-for="(s, i) in sets" :key="i" class="card">
          <span>Set {{ i + 1 }} <small class="muted">a {{ s.target }}{{ s.winner === null ? ", non finito" : "" }}</small></span>
          <span class="num">
            <span class="team-a">{{ s.score[0] }}</span> – <span class="team-b">{{ s.score[1] }}</span>
          </span>
        </li>
      </ol>

      <RouterLink v-if="table.state.recorded" :to="`/matches/${view.id}`" class="btn block">Guarda nello storico</RouterLink>
      <p v-else class="muted" role="status">Sto salvando la partita…</p>
    </template>
    <p v-else>Non avete giocato nessuna mano: non è stato registrato niente.</p>
  </section>
</template>

<style scoped>
h1 {
  font-size: 1.9rem;
  margin-bottom: 12px;
}
.result {
  padding: 12px 14px;
}
.team {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 0;
}
.team + .team {
  border-top: 1px dashed var(--line);
}
.players {
  display: grid;
  gap: 6px;
  min-width: 0;
  font-weight: 700;
}
.won {
  font-size: 2.6rem;
  font-weight: 800;
}
.result p {
  margin: 6px 0 0;
  text-align: center;
}
.sets {
  list-style: none;
  margin: 0 0 16px;
  padding: 0;
  display: grid;
  gap: 8px;
}
.sets li {
  display: flex;
  justify-content: space-between;
  padding: 12px 14px;
  font-weight: 700;
}
</style>
