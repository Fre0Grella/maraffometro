<!-- My cards as a fan: press and it opens, slide to pick the one under the finger. -->
<script setup lang="ts">
import type { Card } from "@maraffometro/shared";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import DeckCard from "./DeckCard.vue";
import { cardName, fan, fanHit } from "./layout";

const props = defineProps<{ cards: readonly Card[]; playable: readonly Card[]; selected: Card | null }>();
const emit = defineEmits<{ select: [Card | null] }>();

const root = ref<HTMLElement>();
const width = ref(360);
let observer: ResizeObserver | undefined;
onMounted(() => {
  if (typeof ResizeObserver === "undefined") return;
  observer = new ResizeObserver(([entry]) => (width.value = entry!.contentRect.width || width.value));
  observer.observe(root.value!);
});
onBeforeUnmount(() => observer?.disconnect());

/** The finger is down on the fan. */
const pressing = ref(false);
const hover = ref<Card | null>(null);
let startX = 0;
let slid = false;
const shape = computed(() => fan(props.cards.length, width.value, pressing.value));

const xOf = (e: PointerEvent) => e.clientX - root.value!.getBoundingClientRect().left;
function cardAt(i: number | null): Card | null {
  const card = i === null ? undefined : props.cards[i];
  return card && props.playable.includes(card) ? card : null;
}

function down(e: PointerEvent) {
  if (e.button > 0) return;
  // A tap picks what is seen, so it's measured on the closed fan.
  const i = fanHit(fan(props.cards.length, width.value, false), xOf(e));
  if (i === null) return emit("select", null);
  root.value!.setPointerCapture?.(e.pointerId);
  startX = e.clientX;
  slid = false;
  hover.value = cardAt(i);
  pressing.value = true;
}
function move(e: PointerEvent) {
  if (!pressing.value || (!slid && Math.abs(e.clientX - startX) < 8)) return;
  slid = true;
  hover.value = cardAt(fanHit(shape.value, xOf(e), true));
}
function up() {
  if (!pressing.value) return;
  emit("select", hover.value);
  cancel();
}
function cancel() {
  pressing.value = false;
  hover.value = null;
}

function arrows(e: KeyboardEvent) {
  const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
  if (!step) return;
  e.preventDefault();
  const buttons = [...root.value!.querySelectorAll("button")];
  buttons[buttons.indexOf(e.target as HTMLButtonElement) + step]?.focus();
}

function style(i: number) {
  const f = shape.value;
  const off = i - (f.count - 1) / 2;
  const card = props.cards[i]!;
  const lift = card === hover.value ? 34 : card === props.selected ? 26 : 0;
  return {
    width: `${f.cardWidth}px`,
    transform: `translate(${f.left + f.step * i}px, ${off * off * 0.7 - lift}px) rotate(${off * 2.2}deg)`,
    zIndex: i,
  };
}
</script>

<template>
  <div
    ref="root"
    class="fan"
    role="group"
    aria-label="Le tue carte"
    :style="{ height: `${shape.cardWidth * 1.8 + 44}px` }"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="up"
    @pointercancel="cancel"
    @keydown="arrows"
  >
    <!-- A click with no detail comes from the keyboard: pointers are handled above. -->
    <button
      v-for="(card, i) in cards"
      :key="card"
      type="button"
      :data-card="card"
      :class="{ off: !playable.includes(card), raised: card === selected || card === hover }"
      :style="style(i)"
      :aria-label="cardName(card)"
      :aria-pressed="card === selected"
      :aria-disabled="!playable.includes(card)"
      @click="$event.detail === 0 && playable.includes(card) && emit('select', card)"
    >
      <DeckCard :card="card" />
    </button>
  </div>
</template>

<style scoped>
.fan {
  position: relative;
  width: 100%;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
button {
  position: absolute;
  top: 34px;
  left: 0;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  cursor: pointer;
  box-shadow: -2px 0 6px rgba(0, 0, 0, 0.35);
  transition: transform 0.15s ease, width 0.15s ease;
}
button.off {
  filter: brightness(0.5) grayscale(0.7);
  cursor: default;
}
button.raised {
  box-shadow: 0 0 0 3px #e2b04a, 0 8px 14px rgba(0, 0, 0, 0.45);
}
</style>
