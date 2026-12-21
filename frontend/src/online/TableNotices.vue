<!-- Someone slow or gone, a knock to wake me, and a refused action. -->
<script setup lang="ts">
import { SEATS, type Seat, type ToTable } from "@maraffometro/shared";
import { computed, onBeforeUnmount, reactive, ref, watch } from "vue";
import type { TableConnection } from "./connection";

const props = defineProps<{ state: TableConnection["state"]; mySeat: Seat; names: string[]; refused: boolean }>();
const emit = defineEmits<{ act: [ToTable] }>();

const SLOW_MS = 20_000;
const GONE_MS = 3 * 60_000;
const view = computed(() => props.state.view!);

/** The one other player the table is waiting for, and for which move. */
const awaited = computed(() => {
  const v = view.value;
  const seat = v.waitingFor.length === 1 && !v.paused ? v.waitingFor[0]! : null;
  return seat === null || seat === props.mySeat ? null : { seat, key: `${seat} ${v.phase} ${v.trick.length} ${v.thrown}` };
});
const slow = ref(false);
let slowTimer: ReturnType<typeof setTimeout> | undefined;
function wait() {
  slow.value = false;
  clearTimeout(slowTimer);
  if (awaited.value) slowTimer = setTimeout(() => (slow.value = true), SLOW_MS);
}
watch(() => awaited.value?.key, wait, { immediate: true });
function wake() {
  emit("act", { type: "wake", seat: awaited.value!.seat });
  wait();
}

/** Seats whose phone has been away long enough to offer a pause. */
const gone = reactive(new Set<Seat>());
const goneTimers = new Map<Seat, ReturnType<typeof setTimeout>>();
watch(
  () => [...props.state.online],
  (online) => {
    for (const seat of SEATS) {
      if (seat === props.mySeat) continue;
      if (online.includes(seat)) {
        clearTimeout(goneTimers.get(seat));
        goneTimers.delete(seat);
        gone.delete(seat);
      } else if (!goneTimers.has(seat)) {
        goneTimers.set(seat, setTimeout(() => gone.add(seat), GONE_MS));
      }
    }
  },
  { immediate: true },
);

const woken = ref<string | null>(null);
let wokenTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => props.state.wake?.n,
  () => {
    const wake = props.state.wake;
    if (!wake || wake.seat !== props.mySeat) return;
    woken.value = `${props.names[wake.by]} bussa: tocca a te!`;
    navigator.vibrate?.([200, 100, 200]);
    clearTimeout(wokenTimer);
    wokenTimer = setTimeout(() => (woken.value = null), 4000);
  },
);

onBeforeUnmount(() => {
  clearTimeout(slowTimer);
  clearTimeout(wokenTimer);
  goneTimers.forEach(clearTimeout);
});
</script>

<template>
  <div class="notices">
    <p v-if="woken" class="toast" role="alert">{{ woken }}</p>
    <p v-if="refused" class="toast" role="alert">Non puoi adesso</p>
    <button v-if="slow && awaited" class="btn small" @click="wake">Sveglia!</button>
    <template v-if="!view.paused && gone.size">
      <span>{{ [...gone].map((s) => names[s]).join(", ") }} non torna.</span>
      <button class="btn small ghost" @click="emit('act', { type: 'pause' })">Metti in pausa</button>
    </template>
  </div>
</template>

<style scoped>
.notices {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.toast {
  margin: 0;
  padding: 6px 14px;
  border-radius: 999px;
  background: #f6e5bd;
  color: #2a1f17;
  font-weight: 800;
}
</style>
