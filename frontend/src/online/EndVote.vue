<!-- "Chiudiamo qui": the match ends early once all four agree. -->
<script setup lang="ts">
import { computed } from "vue";
import type { TableConnection } from "./connection";

const props = defineProps<{ table: TableConnection }>();
const view = computed(() => props.table.state.view!);
const mine = computed(() => view.value.mySeat !== null && view.value.wantEnd.includes(view.value.mySeat));
const agreed = computed(() =>
  view.value.wantEnd.map((s) => props.table.state.players[view.value.seats[s]!]?.name).join(", "),
);
</script>

<template>
  <div class="vote">
    <button class="btn block" :class="mine ? 'ghost' : 'danger'" :aria-pressed="mine" @click="table.send({ type: 'want_end', on: !mine })">
      {{ mine ? "Ci ho ripensato: continuiamo" : "Chiudiamo qui" }}
    </button>
    <p class="muted" role="status">
      <template v-if="agreed">D'accordo {{ view.wantEnd.length }} su 4: {{ agreed }}.</template>
      Serve il sì di tutti e quattro; i set finiti contano.
    </p>
  </div>
</template>

<style scoped>
.vote {
  display: grid;
  gap: 8px;
}
.vote p {
  margin: 0;
  font-size: 0.9rem;
}
</style>
