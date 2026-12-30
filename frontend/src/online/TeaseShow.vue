<!-- One phrase or throw, played out over the table from whoever did it. -->
<script setup lang="ts">
import type { Phrase, Seat } from "@maraffometro/shared";
import { computed, onMounted, ref } from "vue";
import type { Pose } from "@/components/VecchioDialog.vue";
import type { Tease } from "./connection";
import { POSITIONS, relSeat, THROWABLE_NAMES } from "./layout";
import { play } from "./sounds";
import ThrowableArt from "./ThrowableArt.vue";

const props = defineProps<{ tease: Tease; mySeat: Seat; names: string[] }>();

/** The phrases the Vecchio acts out. */
const POSES: Partial<Record<Phrase, Pose>> = {
  "Beccami!": "sbatte",
  "'Ste carte fanno pietà": "sbuffa",
  "Ma dormi?": "dorme",
  "Bella!": "brinda",
};

const badge = (seat: Seat) => document.querySelector(`[data-seat="${seat}"] .avatar`);
/** The player's place on the screen. */
function spot(seat: Seat) {
  const box = badge(seat)?.getBoundingClientRect();
  if (box) return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  const { innerWidth: x, innerHeight: y } = window;
  return { bottom: { x: x / 2, y: y * 0.75 }, right: { x: x - 40, y: y / 2 }, top: { x: x / 2, y: 90 }, left: { x: 40, y: y / 2 } }[
    POSITIONS[relSeat(seat, props.mySeat)]
  ];
}

const from = spot(props.tease.by);
/** Low on the screen, the bubble goes above the player. */
const low = from.y > window.innerHeight / 2;
/** Never off the edge of the screen. */
const bubble = { left: `${Math.max(104, Math.min(window.innerWidth - 104, from.x))}px`, top: `${from.y + (low ? -24 : 24)}px` };

const target = props.tease.type === "throw" ? props.tease.at : null;
const to = target === null ? from : spot(target);
const atMe = target === props.mySeat;
const thing = ref<HTMLElement>();
const landed = ref(false);
const told = computed(() => {
  const t = props.tease;
  return t.type === "throw" ? `${props.names[t.by]} tira ${THROWABLE_NAMES[t.what]} a ${props.names[t.at]}` : "";
});

function land() {
  if (props.tease.type !== "throw") return;
  landed.value = true;
  play(props.tease.what);
  if (atMe) navigator.vibrate?.([60, 40, 120]);
  badge(props.tease.at)?.animate?.(
    [0, -7, 7, -5, 5, 0].map((x) => ({ transform: `translateX(${x}px) rotate(${x}deg)` })),
    { duration: 450 },
  );
}

onMounted(() => {
  play(props.tease.type);
  if (props.tease.type === "say") return;
  const at = (x: number, y: number, more: string) => ({ transform: `translate(${x}px, ${y}px) translate(-50%, -50%) ${more}` });
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const flight = still
    ? undefined
    : thing.value!.animate?.(
        [
          at(from.x, from.y, "scale(0.5)"),
          at((from.x + to.x) / 2, Math.min(from.y, to.y) - 90, "scale(1.5) rotate(270deg)"),
          at(to.x, to.y, "scale(1) rotate(540deg)"),
        ],
        { duration: 650, easing: "linear" },
      );
  if (flight) flight.onfinish = land;
  else land();
});
</script>

<template>
  <div v-if="tease.type === 'say'" class="bubble" :class="{ low }" :style="bubble" role="status">
    <img v-if="POSES[tease.phrase]" :src="`/vecchio/${POSES[tease.phrase]}.webp`" alt="" width="64" height="64" />
    <span><small>{{ names[tease.by] }}</small>{{ tease.phrase }}</span>
  </div>
  <div
    v-else
    ref="thing"
    class="thing"
    :class="{ landed, big: landed && atMe }"
    :style="{ transform: `translate(${to.x}px, ${to.y}px) translate(-50%, -50%)` }"
    role="status"
  >
    <span class="sr-only">{{ told }}</span>
    <ThrowableArt :what="tease.what" :landed="landed" />
  </div>
</template>

<style scoped>
.bubble,
.thing {
  position: fixed;
  z-index: 30;
  pointer-events: none;
}
.bubble {
  display: flex;
  align-items: center;
  gap: 6px;
  width: max-content;
  max-width: 200px;
  padding: 6px 12px;
  transform: translate(-50%, 0);
  border: 2px solid #2a1f17;
  border-radius: 16px;
  background: #fffaf1;
  color: #2a1f17;
  font-weight: 800;
  line-height: 1.15;
  animation: pop 4s ease-out both;
  transform-origin: 50% 0;
}
.bubble.low {
  transform: translate(-50%, -100%);
  transform-origin: 50% 100%;
}
.bubble small {
  display: block;
  color: #6b5a4b;
  font-size: 0.7rem;
}
.thing {
  top: 0;
  left: 0;
  width: 56px;
  height: 56px;
}
.thing svg {
  display: block;
  width: 100%;
  height: 100%;
}
.landed {
  width: 96px;
  height: 96px;
}
.landed.big {
  width: 190px;
  height: 190px;
}
.landed svg {
  animation: splat 3s ease-in both;
}
@keyframes pop {
  from {
    opacity: 0;
    scale: 0.3;
  }
  5% {
    opacity: 1;
    scale: 1.12;
  }
  9%,
  92% {
    opacity: 1;
    scale: 1;
  }
  to {
    opacity: 0;
  }
}
@keyframes splat {
  from {
    scale: 0.4;
  }
  5% {
    scale: 1.2;
  }
  9%,
  60% {
    opacity: 1;
    scale: 1;
    translate: 0 0;
  }
  to {
    opacity: 0;
    translate: 0 22px;
  }
}
</style>
