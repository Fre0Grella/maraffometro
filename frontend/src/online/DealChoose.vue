<!-- After a knock: the dealer picks the batches, the direction and who gets the first one. -->
<script setup lang="ts">
import { SEATS, type Seat, type ToTable } from "@maraffometro/shared";
import { computed, ref } from "vue";
import { readStored, writeStored } from "@/composables/storage";
import { parseChoice, PRESETS, remaining } from "./layout";

const props = defineProps<{
  dealer: Seat;
  /** By seat. */
  names: string[];
  busy: boolean;
}>();
const emit = defineEmits<{ act: [ToTable] }>();

const KEY = "online-dealing";
const stored = parseChoice(readStored(KEY));
const batches = ref([...stored.batches]);
const direction = ref(stored.direction);
const firstRel = ref(stored.firstRel);
const custom = ref(!PRESETS.some((p) => p.batches.join() === stored.batches.join()));
const left = computed(() => remaining(batches.value));
const seatOf = (rel: Seat) => ((props.dealer + rel) % 4) as Seat;

function preset(b: number[]) {
  custom.value = false;
  batches.value = [...b];
}
function startCustom() {
  custom.value = true;
  batches.value = [];
}
function confirm() {
  writeStored(KEY, JSON.stringify({ direction: direction.value, firstRel: firstRel.value, batches: batches.value }));
  emit("act", {
    type: "dealing",
    dealing: { direction: direction.value, first: seatOf(firstRel.value), batches: [...batches.value] },
  });
}
</script>

<template>
  <div class="panel choose">
    <h2>Hanno bussato: come dai?</h2>
    <div class="row" role="group" aria-label="Mandate">
      <button
        v-for="p in PRESETS"
        :key="p.name"
        class="chip"
        :aria-pressed="!custom && batches.join() === p.batches.join()"
        @click="preset(p.batches)"
      >{{ p.name }}</button>
      <button class="chip" :aria-pressed="custom" @click="startCustom">A modo mio</button>
    </div>
    <template v-if="custom">
      <p>Mandate: <strong>{{ batches.join("-") || "nessuna" }}</strong> · mancano {{ left }}</p>
      <div class="row" role="group" aria-label="Aggiungi una mandata">
        <button v-for="n in left" :key="n" class="chip" :aria-label="`Aggiungi ${n}`" @click="batches.push(n)">+{{ n }}</button>
        <button v-if="batches.length" class="chip" @click="batches.pop()">Togli</button>
      </div>
    </template>
    <div class="row" role="group" aria-label="Verso">
      <button class="chip" :aria-pressed="direction === -1" @click="direction = -1">Orario</button>
      <button class="chip" :aria-pressed="direction === 1" @click="direction = 1">Antiorario</button>
    </div>
    <p>Prima a:</p>
    <div class="row" role="group" aria-label="Chi riceve per primo">
      <button v-for="rel in SEATS" :key="rel" class="chip" :aria-pressed="firstRel === rel" @click="firstRel = rel">
        {{ rel === 0 ? "Me" : names[seatOf(rel)] }}
      </button>
    </div>
    <button class="btn block" :disabled="busy || left !== 0" @click="confirm">Dai così</button>
  </div>
</template>

<style scoped>
.choose {
  display: grid;
  gap: 8px;
}
h2 {
  font-size: 1.1rem;
}
p {
  margin: 0;
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
