<!-- What goes with the selected card: the calls I may truly make, when I lead, and "Gioca". -->
<script setup lang="ts">
import { callsAllowed, type Call } from "@maraffometro/shared";
import { CALL_MEANINGS, CALL_NAMES, callsText } from "./layout";

const props = defineProps<{ possible: readonly Call[]; myTurn: boolean; busy: boolean }>();
const calls = defineModel<Call[]>({ required: true });
defineEmits<{ play: [] }>();

/** A call that can't go with those chosen takes their place. */
function toggle(c: Call) {
  calls.value = calls.value.includes(c)
    ? calls.value.filter((x) => x !== c)
    : [...calls.value.filter((x) => callsAllowed([x, c], [...props.possible])), c];
}
</script>

<template>
  <div class="playbar">
    <div v-if="possible.length" class="calls" role="group" aria-label="Chiamate">
      <button
        v-for="c in possible"
        :key="c"
        class="call"
        :data-call="c"
        :aria-pressed="calls.includes(c)"
        @click="toggle(c)"
      >
        <strong>{{ CALL_NAMES[c] }}</strong>
        <small>{{ CALL_MEANINGS[c] }}</small>
      </button>
    </div>
    <p v-if="possible.includes('maraffa') && !calls.includes('maraffa')" role="status">
      Tocca «Maraffa!»: se non la dichiari ora non vale.
    </p>
    <button class="btn block" :disabled="!myTurn || busy" @click="$emit('play')">
      Gioca<template v-if="calls.length"> · {{ callsText(calls) }}</template>
    </button>
    <small v-if="myTurn">o lancia la carta verso l'alto</small>
  </div>
</template>

<style scoped>
.playbar {
  display: grid;
  gap: 6px;
  /* Clear of the sort button, which rides on the fan's corner. */
  padding: 0 4px 4px;
  text-align: center;
}
.calls {
  display: flex;
  gap: 6px;
}
.call {
  flex: 1;
  display: grid;
  align-content: center;
  min-height: 50px;
  padding: 4px 6px;
  border: 1.5px solid rgba(244, 236, 221, 0.6);
  border-radius: var(--radius-sm);
  background: rgba(0, 0, 0, 0.25);
  color: #f4ecdd;
  line-height: 1.15;
  cursor: pointer;
  transition: transform 0.12s ease;
}
.call small {
  font-size: 0.72rem;
}
.call[aria-pressed="true"] {
  border-color: #ffd56b;
  background: #ffd56b;
  color: #2a1f17;
  transform: scale(1.04);
}
p {
  margin: 0;
  color: #f6e5bd;
  font-size: 0.85rem;
}
.playbar > small {
  opacity: 0.8;
}
</style>
