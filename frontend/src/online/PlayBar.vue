<!-- What goes with the selected card: the calls, when I lead, and "Gioca". -->
<script setup lang="ts">
import { callsAllowed, CALLS, trueCalls, type Call, type Card, type Suit, type ToTable } from "@maraffometro/shared";
import { computed, ref } from "vue";
import { CALL_NAMES } from "./layout";

const props = defineProps<{
  hand: readonly Card[];
  card: Card;
  trump: Suit;
  /** The first trick of the hand. */
  opening: boolean;
  /** The next card played leads the trick, and it is mine. */
  leading: boolean;
  myTurn: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{ act: [ToTable] }>();

const chosen = ref<Call[]>([]);
const possible = computed(() => trueCalls(props.hand, props.card, props.trump, props.opening));
/** Fuori tutto and maraffa only exist on the first trick. */
const shown = computed(() => CALLS.filter((c) => props.opening || (c !== "fuori_tutto" && c !== "maraffa")));
/** Another tap on the table may have changed what is true since the choice. */
const calls = computed(() => chosen.value.filter((c) => possible.value.includes(c)));
const allowed = (c: Call) => calls.value.includes(c) || callsAllowed([...calls.value, c], possible.value);

function toggle(c: Call) {
  chosen.value = calls.value.includes(c) ? calls.value.filter((x) => x !== c) : [...calls.value, c];
}
function play() {
  emit("act", { type: "play", card: props.card, calls: props.leading ? calls.value : [] });
}
</script>

<template>
  <div class="playbar">
    <div v-if="leading" class="calls" role="group" aria-label="Chiamate">
      <button
        v-for="c in shown"
        :key="c"
        class="chip"
        :data-call="c"
        :aria-pressed="calls.includes(c)"
        :disabled="!allowed(c)"
        @click="toggle(c)"
      >{{ CALL_NAMES[c] }}</button>
    </div>
    <p v-if="leading && possible.includes('maraffa') && !calls.includes('maraffa')" role="status">
      Tocca «Maraffa!»: se non la dichiari ora non vale.
    </p>
    <button class="btn play" :disabled="!myTurn || busy" @click="play">Gioca</button>
  </div>
</template>

<style scoped>
.playbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.calls {
  display: contents;
}
p {
  width: 100%;
  margin: 0;
  color: #f6e5bd;
  font-size: 0.85rem;
  text-align: center;
}
.calls .chip {
  min-height: 36px;
}
.play {
  min-height: 40px;
}
</style>
