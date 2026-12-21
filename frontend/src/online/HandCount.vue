<!-- The hand counted out; at the end of a set, who won it and whether to play on. -->
<script setup lang="ts">
import {
  MARAFFA_BONUS,
  scoreSet,
  SET_TARGETS,
  teamOfSeat,
  type Seat,
  type Team,
  type TableView,
  type ToTable,
} from "@maraffometro/shared";
import { computed, ref } from "vue";

const props = defineProps<{ view: TableView; mySeat: Seat; names: string[]; busy: boolean }>();
const emit = defineEmits<{ act: [ToTable] }>();

const us = computed(() => teamOfSeat(props.mySeat));
const sides = computed(() => {
  const { hand, score } = props.view.lastHand!;
  return ([us.value, 1 - us.value] as Team[]).map((team) => ({
    pair: `${props.names[team]} e ${props.names[team + 2]}`,
    points: hand.points[team],
    bonus: hand.maraffa && teamOfSeat(hand.manoSeat) === team,
    hand: score[team],
    total: props.view.score[team],
  }));
});
const over = computed(() => props.view.phase === "set_over");
const winner = computed(() => (over.value ? scoreSet(props.view.sets.at(-1)!).winner : null));
const gatherer = computed(() => props.view.waitingFor[0]!);

const proposal = computed(() => props.view.proposal);
const accepted = computed(() => !!proposal.value?.yes.includes(props.mySeat));
const confirming = ref(false);
</script>

<template>
  <div class="panel count">
    <h2 v-if="winner !== null">{{ winner === us ? "Set vostro!" : "Set agli altri" }}</h2>
    <h2 v-else>La conta</h2>
    <table>
      <thead>
        <tr><th scope="col">Coppia</th><th scope="col">Mano</th><th scope="col">Totale</th></tr>
      </thead>
      <tbody>
        <tr v-for="(s, i) in sides" :key="i">
          <th scope="row">{{ s.pair }}</th>
          <td>
            <span class="num">{{ s.hand }}</span>
            <small v-if="s.bonus">{{ s.points }} + {{ MARAFFA_BONUS }} maraffa</small>
          </td>
          <td class="num total">{{ s.total }}</td>
        </tr>
      </tbody>
    </table>

    <template v-if="!over">
      <button v-if="gatherer === mySeat" class="btn block" :disabled="busy" @click="emit('act', { type: 'next_hand' })">Mescola</button>
      <p v-else>Mescola {{ names[gatherer] }}…</p>
    </template>

    <template v-else>
      <div v-if="proposal" role="status">
        <p>Un altro set ai {{ proposal.target }}? Ci stanno: {{ proposal.yes.map((s) => names[s]).join(", ") }}</p>
        <button
          v-if="!accepted"
          class="btn block"
          :disabled="busy"
          @click="emit('act', { type: 'another_set', target: proposal.target })"
        >Ci sto</button>
      </div>
      <p v-else>Un altro set?</p>
      <div class="row">
        <button
          v-for="t in SET_TARGETS.filter((t) => t !== proposal?.target)"
          :key="t"
          class="btn small ghost"
          :data-target="t"
          :disabled="busy"
          @click="emit('act', { type: 'another_set', target: t })"
        >{{ proposal ? "Meglio ai" : "Ai" }} {{ t }}</button>
      </div>
      <div v-if="confirming" class="row" role="group" aria-label="Conferma fine partita">
        <p>La partita finisce per tutti. Sicuro?</p>
        <button class="btn small" :disabled="busy" @click="emit('act', { type: 'finish' })">Sì, finiamo</button>
        <button class="btn small ghost" @click="confirming = false">No</button>
      </div>
      <button v-else class="btn small ghost" @click="confirming = true">Finiamo qui</button>
    </template>
  </div>
</template>

<style scoped>
.count {
  display: grid;
  gap: 10px;
  text-align: center;
}
p {
  margin: 0 0 6px;
  width: 100%;
}
table {
  width: 100%;
  border-collapse: collapse;
}
th,
td {
  padding: 6px 4px;
  border-bottom: 1px solid rgba(244, 236, 221, 0.25);
}
thead th {
  font-size: 0.75rem;
}
tbody th {
  text-align: left;
}
td small {
  display: block;
  color: #f6e5bd;
  font-size: 0.72rem;
}
.total {
  font-size: 1.4rem;
  font-weight: 700;
}
.row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
</style>
