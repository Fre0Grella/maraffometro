<!-- The hand counted out, on the scorekeeper's board; at the end of a set, who won it and whether to play on. -->
<script setup lang="ts">
import { scoreSet, type Seat, type TableView, type ToTable } from "@maraffometro/shared";
import { computed, ref, type VNode } from "vue";
import ScoreBoard from "@/components/ScoreBoard.vue";
import SetHands from "@/components/SetHands.vue";
import SetWon from "@/components/SetWon.vue";
import type { Person } from "./layout";

const props = defineProps<{ view: TableView; mySeat: Seat; people: Person[]; busy: boolean }>();
const emit = defineEmits<{ act: [ToTable] }>();

const set = computed(() => props.view.sets.at(-1)!);
const winner = computed(() => (props.view.phase === "set_over" ? scoreSet(set.value).winner : null));
const gatherer = computed(() => props.view.waitingFor[0]!);
const proposal = computed(() => props.view.proposal);
const accepted = computed(() => !!proposal.value?.yes.includes(props.mySeat));
const confirming = ref(false);
</script>

<template>
  <div class="count">
    <h2 v-if="winner === null">La conta</h2>
    <ScoreBoard
      :players="people"
      :score="view.score"
      :target="set.target"
      :mano-team="null"
      :added="view.lastHand!.score"
    />

    <template v-if="winner === null">
      <button v-if="gatherer === mySeat" class="btn block" :disabled="busy" @click="emit('act', { type: 'next_hand' })">Mescola</button>
      <p v-else class="muted">Mescola {{ people[gatherer]!.name }}…</p>
    </template>
    <SetWon
      v-else
      :number="view.sets.length"
      :winner="winner"
      :players="people"
      :score="view.score"
      :sets-won="view.setsWon"
      :proposed="proposal?.target"
      :disabled="busy"
      @next="emit('act', { type: 'another_set', target: $event })"
      @finish="confirming = true"
    >
      <template v-if="proposal" #ask>
        <span role="status">Un altro ai {{ proposal.target }}? Ci stanno: {{ proposal.yes.map((s) => people[s]!.name).join(", ") }}</span>
      </template>
      <template v-if="proposal && !accepted" #target="{ target }">
        {{ target === proposal.target ? `Ci sto: ${target}` : `Set a ${target}` }}
      </template>
      <div
        v-if="confirming"
        class="confirm"
        role="group"
        aria-label="Conferma fine partita"
        @vue:mounted="({ el }: VNode) => (el as HTMLElement).scrollIntoView?.({ block: 'nearest' })"
      >
        <p>La partita finisce per tutti. Sicuro?</p>
        <button class="btn small" :disabled="busy" @click="emit('act', { type: 'finish' })">Sì, finiamo</button>
        <button class="btn small ghost" @click="confirming = false">No</button>
      </div>
    </SetWon>
    <SetHands :hands="set.hands" :players="people" />
  </div>
</template>

<style scoped>
.count {
  display: grid;
  gap: 12px;
  margin: auto 0;
  padding: 10px 6px;
}
h2,
p {
  margin: 0;
  text-align: center;
}
.confirm {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
.confirm p {
  width: 100%;
}
</style>
