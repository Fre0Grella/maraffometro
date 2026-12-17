<script lang="ts">
/** The Vecchio's poses, one picture each in public/vecchio/. */
const POSES = ["chiusa", "aperta", "dito", "conti", "dorme", "sbatte", "scuote", "brinda", "sbuffa"] as const;
export type Pose = (typeof POSES)[number];
</script>

<script setup lang="ts">
/**
 * An old video game's dialog box: the Vecchio's portrait in the bottom-right
 * corner. Given `text`, he types it out a few letters at a time: pointing
 * first, then moving his mouth, then from halfway on holding `reaction`, the
 * scene for this match (a toast when nothing stands out), to the end; a tap shows it all. Given `pose`, he
 * holds it over the default slot.
 */
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

const props = defineProps<{ pose?: Pose; text?: string; reaction?: Pose }>();
const scene = computed(() => props.reaction ?? "brinda");

const CHARS_PER_TICK = 2;
const TICK_MS = 30;
const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

const shown = ref(props.text && !reduced ? 0 : Infinity);
const typing = computed(() => !!props.text && shown.value < props.text.length);
let timer: ReturnType<typeof setInterval> | undefined;

onMounted(() => {
  // Every pose in the cache before the first one is needed, so the mouth doesn't blink.
  for (const p of POSES) new Image().src = src(p);
  if (typing.value) {
    timer = setInterval(() => {
      shown.value += CHARS_PER_TICK;
      if (!typing.value) clearInterval(timer);
    }, TICK_MS);
  }
});
onBeforeUnmount(() => clearInterval(timer));

function src(p: Pose) {
  return `/vecchio/${p}.webp`;
}

const frame = computed<Pose>(() => {
  if (props.pose) return props.pose;
  const n = shown.value;
  if (n >= props.text!.length * 0.45) return scene.value;
  if (n < 80) return "dito";
  return Math.floor(n / 8) % 2 ? "aperta" : "chiusa";
});
</script>

<template>
  <div class="dialog" @click="shown = Infinity">
    <p class="name">Il Vecchio</p>
    <template v-if="text">
      <p class="sr-only">{{ text }}</p>
      <p class="text" aria-hidden="true">
        {{ text.slice(0, shown) }}<span v-if="!typing" class="next">▼</span>
      </p>
    </template>
    <slot />
    <div class="foot">
      <slot name="foot" />
      <img class="portrait" :src="src(frame)" alt="" width="200" height="200" />
    </div>
  </div>
</template>

<style scoped>
.dialog {
  position: relative;
  padding: 18px 14px 0;
  border: 3px solid var(--ink);
  border-radius: var(--radius-sm);
  background: var(--card);
  box-shadow: 4px 4px 0 var(--ink);
}
.name {
  position: absolute;
  top: -13px;
  left: 12px;
  margin: 0;
  padding: 1px 10px;
  border: 2px solid var(--ink);
  border-radius: 6px;
  background: var(--gold);
  color: var(--ink);
  font-family: var(--display);
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.text {
  margin: 0;
  white-space: pre-line;
  line-height: 1.5;
}
.next {
  margin-left: 4px;
  font-size: 0.7rem;
  animation: blink 1s steps(2) infinite;
}
.foot {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
}
.portrait {
  flex: none;
  width: 200px;
  height: 200px;
  margin: -24px -14px 0 auto;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
@keyframes blink {
  to {
    visibility: hidden;
  }
}
@media (prefers-reduced-motion: reduce) {
  .next {
    animation: none;
  }
}
</style>
