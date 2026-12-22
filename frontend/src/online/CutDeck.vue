<!-- The deck seen edge-on: the cutter drags along it and lifts, everyone else watches. -->
<script setup lang="ts">
import { DECK, type ToTable } from "@maraffometro/shared";
import { computed, onBeforeUnmount, ref } from "vue";
import { throttleChanged } from "./layout";

const props = defineProps<{ mine: boolean; name: string; cuttingAt: number | null; busy: boolean }>();
const emit = defineEmits<{ act: [ToTable] }>();

const chosen = ref(20);
const at = computed(() => (props.mine ? chosen.value : props.cuttingAt));
const relay = throttleChanged((n) => emit("act", { type: "cutting", at: n }), 200);
onBeforeUnmount(relay.cancel);

function choose(n: number) {
  chosen.value = Math.max(1, Math.min(DECK.length - 1, n));
  relay(chosen.value);
}
function drag(e: PointerEvent) {
  if (!props.mine || (e.type === "pointermove" && e.buttons === 0)) return;
  const el = e.currentTarget as HTMLElement;
  if (e.type === "pointerdown") el.setPointerCapture?.(e.pointerId);
  const box = el.getBoundingClientRect();
  if (box.width) choose(Math.round(((e.clientX - box.left) / box.width) * DECK.length));
}
function lift() {
  relay.cancel();
  emit("act", { type: "cut", at: chosen.value });
}
</script>

<template>
  <div class="cut">
    <p>{{ mine ? "Taglia il mazzo: trascina dove vuoi alzare." : `${name} sta tagliando` }}</p>
    <div class="deck" :class="{ mine }" aria-hidden="true" @pointerdown="drag" @pointermove="drag">
      <span v-for="i in DECK.length" :key="i" :class="{ top: at !== null && i <= at }" />
    </div>
    <template v-if="mine">
      <input
        type="range"
        min="1"
        :max="DECK.length - 1"
        :value="chosen"
        aria-label="Dove alzare il mazzo"
        :aria-valuetext="`${chosen} carte`"
        @input="choose(Number(($event.target as HTMLInputElement).value))"
      />
      <div class="row">
        <button class="btn" :disabled="busy" @click="lift">Taglia qui</button>
        <button class="btn ghost" :disabled="busy" @click="emit('act', { type: 'knock' })">Bussa</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.cut {
  display: grid;
  gap: 10px;
  justify-items: stretch;
  text-align: center;
}
.deck {
  display: flex;
  height: 96px;
  padding-top: 18px;
}
.deck.mine {
  cursor: ew-resize;
  touch-action: none;
}
.deck span {
  flex: 1;
  background: #fffaf1;
  border-right: 1px solid #8a7a66;
  border-radius: 2px;
  transition: transform 0.15s ease;
}
.deck span.top {
  transform: translateY(-18px);
  background: #f6e5bd;
}
input {
  width: 100%;
  min-height: 32px;
  accent-color: #e2b04a;
}
.row {
  display: flex;
  justify-content: center;
  gap: 12px;
}
</style>
