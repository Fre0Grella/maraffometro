<!-- A Piacentine card, face up, or its back when `card` is null. Fills its container's width. -->
<script setup lang="ts">
import { rankOf, suitOf, type Card } from "@maraffometro/shared";
import { computed } from "vue";

const props = defineProps<{ card: Card | null }>();

/** Corner label and spoken name of ranks 1 to 10. */
const INDEX = ["A", "2", "3", "4", "5", "6", "7", "F", "C", "R"];
const NAMES = ["Asso", "2", "3", "4", "5", "6", "7", "Fante", "Cavallo", "Re"];

const face = computed(() => {
  if (!props.card) return null;
  const rank = rankOf(props.card) - 1;
  const suit = suitOf(props.card);
  return { suit, index: INDEX[rank]!, label: `${NAMES[rank]!} di ${suit}`, src: `/carte/${props.card}.webp` };
});
</script>

<template>
  <span class="deck-card" :class="{ back: !face }" role="img" :aria-label="face?.label ?? 'Carta coperta'">
    <template v-if="face">
      <img :src="face.src" alt="" draggable="false" decoding="async" />
      <span class="index">
        <b>{{ face.index }}</b>
        <svg viewBox="0 0 40 40"><use :href="`#s-${face.suit}`" /></svg>
      </span>
    </template>
  </span>
</template>

<style scoped>
.deck-card {
  position: relative;
  display: block;
  width: 100%;
  /* The pictures are all 300×576. */
  aspect-ratio: 25 / 48;
  container-type: inline-size;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 8% / 4.2%;
  background: #fff;
  box-shadow: var(--shadow);
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
img {
  display: block;
  width: 100%;
  height: 100%;
}
.index {
  position: absolute;
  top: 0;
  left: 0;
  display: grid;
  justify-items: center;
  min-width: 1.4em;
  padding: 2px 1px 3px;
  border-radius: 0 0 0.35em 0;
  background: #fff;
  color: #2a1f17;
  font-family: var(--display);
  font-size: clamp(11px, 20cqw, 30px);
  line-height: 1;
}
b {
  font-weight: 800;
}
svg {
  width: 0.95em;
  height: 0.95em;
}
.back {
  background: #fffaf1;
}
/* cqw only works on what is inside the container, so the pattern is a child. */
.back::after {
  content: "";
  position: absolute;
  inset: 6cqw;
  border-radius: 6cqw;
  box-shadow: inset 0 0 0 5cqw var(--team-a), inset 0 0 0 7cqw #fffaf1;
  background:
    linear-gradient(45deg, var(--gold) 25%, transparent 25% 75%, var(--gold) 75%) 0 0 / 14cqw 14cqw,
    var(--team-a);
}
</style>
