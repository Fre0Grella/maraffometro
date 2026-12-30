<!-- My cards as a fan: press and it opens, slide to pick the one under the finger, throw it upwards to play it. -->
<script setup lang="ts">
import type { Card } from "@maraffometro/shared";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import DeckCard from "./DeckCard.vue";
import { cardName, fan, fanHit } from "./layout";

const props = defineProps<{ cards: readonly Card[]; playable: readonly Card[]; selected: Card | null; canThrow: boolean; busy: boolean }>();
const emit = defineEmits<{ select: [Card | null]; throw: [Card] }>();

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
/** The card pulled out of the fan, following the finger. */
const held = ref<{ card: Card; dx: number; up: number } | null>(null);
/** Pulled up this far, letting go plays it; back down, it returns to the fan. */
const PULL = 24;
const THROW = 80;
let startX = 0;
let startY = 0;
let slid = false;
let pulledX = 0;
const shape = computed(() => fan(props.cards.length, width.value, pressing.value));

const xOf = (e: PointerEvent) => e.clientX - root.value!.getBoundingClientRect().left;
function cardAt(i: number): Card | null {
  const card = props.cards[i];
  return card && props.playable.includes(card) ? card : null;
}

function down(e: PointerEvent) {
  if (e.button > 0) return;
  // A tap picks the card that is seen there, tilted as it is.
  const i = props.cards.indexOf((e.target as Element).closest<HTMLElement>("[data-card]")?.dataset.card as Card);
  if (i < 0) return emit("select", null);
  root.value!.setPointerCapture?.(e.pointerId);
  startX = e.clientX;
  startY = e.clientY;
  slid = false;
  hover.value = cardAt(i);
  pressing.value = true;
}
function move(e: PointerEvent) {
  if (!pressing.value) return;
  const up = startY - e.clientY;
  const card = held.value?.card ?? hover.value;
  if (card && props.canThrow && !props.busy && up > PULL) {
    held.value = { card, dx: e.clientX - (held.value ? pulledX : (pulledX = e.clientX)), up };
    return;
  }
  held.value = null;
  if (!slid && Math.abs(e.clientX - startX) < 8) return;
  slid = true;
  hover.value = cardAt(fanHit(shape.value, xOf(e)));
}
async function up() {
  if (!pressing.value) return;
  const card = held.value && held.value.up >= THROW ? held.value.card : null;
  if (!card) {
    emit("select", hover.value);
    return cancel();
  }
  pressing.value = false;
  hover.value = null;
  emit("throw", card);
  // It stays out until the table answers, unless nothing was played.
  await nextTick();
  if (!props.busy) held.value = null;
}
watch(
  () => props.busy,
  (busy) => {
    if (!busy) held.value = null;
  },
);
function cancel() {
  pressing.value = false;
  hover.value = null;
  held.value = null;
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
  if (held.value?.card === card) {
    const { dx, up } = held.value;
    return { width: `${f.cardWidth}px`, transform: `translate(${f.left + f.step * i + dx}px, ${-up}px) scale(1.08)`, zIndex: 20 };
  }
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
      :class="{ off: !playable.includes(card), raised: card === selected || card === hover, held: card === held?.card, ready: card === held?.card && held.up >= THROW }"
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
  animation: arrive 0.3s ease-out;
}
/* `translate`, so it adds to the fan's own transform. */
@keyframes arrive {
  from {
    opacity: 0;
    translate: 0 -120px;
  }
}
button.off {
  filter: brightness(0.5) grayscale(0.7);
  cursor: default;
}
button.held {
  transition: none;
}
button.ready {
  box-shadow: 0 0 0 3px #ffd56b, 0 0 26px 6px rgba(255, 213, 107, 0.7);
}
button.raised:not(.ready) {
  box-shadow: 0 0 0 3px #e2b04a, 0 8px 14px rgba(0, 0, 0, 0.45);
}
</style>
