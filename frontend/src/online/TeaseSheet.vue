<!-- Aimed at myself, a phrase for the table; at someone else, something to throw. -->
<script setup lang="ts">
import { PHRASES, TEASE_MS, THROWABLES, type Seat, type ToTable } from "@maraffometro/shared";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import BottomSheet from "@/components/BottomSheet.vue";
import { THROWABLE_LABELS } from "./layout";
import ThrowableArt from "./ThrowableArt.vue";

const props = defineProps<{ aim: Seat | null; mySeat: Seat; names: string[] }>();
const emit = defineEmits<{ act: [ToTable]; close: [] }>();

/** Still the same player while the sheet slides away. */
const at = ref<Seat>(props.mySeat);
watch(
  () => props.aim,
  (aim) => {
    if (aim !== null) at.value = aim;
  },
);
const talking = computed(() => at.value === props.mySeat);
/** The table ignores a second one too soon. */
const resting = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
onBeforeUnmount(() => clearTimeout(timer));
function tease(message: ToTable) {
  emit("act", message);
  emit("close");
  resting.value = true;
  timer = setTimeout(() => (resting.value = false), TEASE_MS);
}
</script>

<template>
  <BottomSheet :open="aim !== null" :title="talking ? 'Dì la tua' : `Tira a ${names[at]}`" @close="emit('close')">
    <template v-if="talking">
      <div class="phrases">
        <button v-for="p in PHRASES" :key="p" class="btn ghost" :disabled="resting" @click="tease({ type: 'say', phrase: p })">{{ p }}</button>
      </div>
      <p class="muted">Per tirare qualcosa a qualcuno, toccalo.</p>
    </template>
    <div v-else class="things">
      <button
        v-for="t in THROWABLES"
        :key="t"
        class="thing card"
        :disabled="resting"
        @click="tease({ type: 'throw', what: t, at })"
      >
        <ThrowableArt :what="t" />
        {{ THROWABLE_LABELS[t] }}
      </button>
    </div>
  </BottomSheet>
</template>

<style scoped>
.phrases {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.phrases .btn {
  padding: 6px 10px;
  line-height: 1.15;
}
p {
  margin: 12px 0 0;
  text-align: center;
}
.things {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.thing {
  display: grid;
  justify-items: center;
  gap: 6px;
  padding: 12px 4px;
  font-weight: 700;
  font-size: 0.9rem;
  cursor: pointer;
}
.thing:disabled {
  opacity: 0.4;
}
.thing svg {
  width: 64px;
}
</style>
