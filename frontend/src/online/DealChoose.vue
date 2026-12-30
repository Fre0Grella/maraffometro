<!-- After a knock: the dealer picks the batches, then on a small table who gets the first one and which way it goes. -->
<script setup lang="ts">
import { SEATS, type Seat, type ToTable } from "@maraffometro/shared";
import { computed, ref } from "vue";
import PlayerAvatar from "@/components/PlayerAvatar.vue";
import { readStored, writeStored } from "@/composables/storage";
import { parseChoice, POSITIONS, PRESETS, remaining, type Person } from "./layout";

const props = defineProps<{
  dealer: Seat;
  /** By seat. */
  people: Person[];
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
/** 1 for whoever gets the first batch, then round the table. */
const turnOf = (rel: Seat) => (((rel - firstRel.value) * direction.value + 4) % 4) + 1;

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
  <div class="choose">
    <h2>Hanno bussato: come dai?</h2>
    <div class="ways" role="group" aria-label="Mandate">
      <button
        v-for="p in PRESETS"
        :key="p.name"
        class="way"
        :aria-pressed="!custom && batches.join() === p.batches.join()"
        @click="preset(p.batches)"
      >
        <span class="piles" aria-hidden="true">
          <span v-for="(n, i) in p.batches" :key="i" class="pile" :style="{ '--n': n }" />
        </span>
        {{ p.name }}
      </button>
      <button class="way" :aria-pressed="custom" @click="startCustom">
        <span class="piles" aria-hidden="true">?</span>
        A modo mio
      </button>
    </div>
    <div v-if="custom" class="custom">
      <p><strong>{{ batches.join("-") || "Quante per volta?" }}</strong><template v-if="left"> · ne mancano {{ left }}</template></p>
      <div class="row" role="group" aria-label="Aggiungi una mandata">
        <button v-for="n in left" :key="n" class="chip" :aria-label="`Aggiungi ${n}`" @click="batches.push(n)">{{ n }}</button>
        <button v-if="batches.length" class="chip" @click="batches.pop()">Togli</button>
      </div>
    </div>

    <p>Chi riceve per primo? E in che verso?</p>
    <div class="round" role="group" aria-label="Chi riceve per primo">
      <button
        v-for="rel in SEATS"
        :key="rel"
        class="place"
        :class="POSITIONS[rel]"
        :aria-pressed="firstRel === rel"
        @click="firstRel = rel"
      >
        <span class="who">
          <PlayerAvatar :player="people[seatOf(rel)]!" :size="40" />
          <b class="num">{{ turnOf(rel) }}</b>
        </span>
        <span class="name">{{ rel === 0 ? "Io" : people[seatOf(rel)]!.name }}</span>
      </button>
      <button class="direction" @click="direction = direction === 1 ? -1 : 1">
        <svg viewBox="0 0 24 24" aria-hidden="true" :class="{ flipped: direction === 1 }">
          <path d="M19 12a7 7 0 1 1-2.5-5.4M17 2.5v4.6h-4.6" />
        </svg>
        {{ direction === 1 ? "Antiorario" : "Orario" }}
      </button>
    </div>
    <button class="btn block" :disabled="busy || left !== 0" @click="confirm">Dai così</button>
  </div>
</template>

<style scoped>
.choose {
  display: grid;
  gap: 12px;
  margin: auto 0;
  text-align: center;
}
h2 {
  font-size: 1.3rem;
}
p {
  margin: 0;
}
.ways {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.way {
  display: grid;
  align-content: space-between;
  justify-items: center;
  gap: 6px;
  min-height: 78px;
  padding: 8px 2px;
  border: 1.5px solid rgba(244, 236, 221, 0.4);
  border-radius: var(--radius-sm);
  background: rgba(0, 0, 0, 0.2);
  color: #f4ecdd;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
}
.way[aria-pressed="true"] {
  border-color: #ffd56b;
  background: rgba(255, 213, 107, 0.18);
  color: #ffd56b;
}
.piles {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  height: 34px;
  font-size: 1.5rem;
  line-height: 34px;
}
/* A pile of cards seen from the side: one edge per card. */
.pile {
  width: 13px;
  height: calc(var(--n) * 3.4px);
  background: repeating-linear-gradient(to top, currentColor 0 2.2px, transparent 2.2px 3.4px);
}
.custom {
  display: grid;
  gap: 8px;
}
.row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}
.round {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-areas: ". top ." "left middle right" ". bottom .";
  place-items: center;
  gap: 4px;
}
.top {
  grid-area: top;
}
.left {
  grid-area: left;
}
.right {
  grid-area: right;
}
.bottom {
  grid-area: bottom;
}
.place {
  display: grid;
  justify-items: center;
  gap: 2px;
  min-width: 64px;
  max-width: 100%;
  padding: 4px;
  border: 0;
  background: none;
  color: #f4ecdd;
  font-size: 0.85rem;
  font-weight: 700;
  cursor: pointer;
}
.who {
  position: relative;
  border-radius: 50%;
}
.who b {
  position: absolute;
  right: -8px;
  bottom: -4px;
  width: 22px;
  border-radius: 50%;
  background: #f4ecdd;
  color: #2a1f17;
  font-size: 0.85rem;
  line-height: 22px;
}
.place[aria-pressed="true"] .who {
  box-shadow: 0 0 0 3px #ffd56b;
}
.place[aria-pressed="true"] b {
  background: #ffd56b;
}
.name {
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.direction {
  grid-area: middle;
  display: grid;
  justify-items: center;
  align-content: center;
  width: 86px;
  height: 86px;
  border: 1.5px solid rgba(244, 236, 221, 0.6);
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.25);
  color: #f4ecdd;
  font-size: 0.75rem;
  font-weight: 700;
  cursor: pointer;
}
.direction svg {
  width: 34px;
  height: 34px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.flipped {
  transform: scaleX(-1);
}
</style>
