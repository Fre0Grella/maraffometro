<script setup lang="ts">
import { handScore, type Hand, type PlayerDTO } from "@maraffometro/shared";
import { computed } from "vue";
import PlayerAvatar from "./PlayerAvatar.vue";

/** The set's hands so far, latest first. */
const props = defineProps<{ hands: readonly Hand[]; players: readonly Pick<PlayerDTO, "name" | "emoji" | "color">[] }>();
const history = computed(() => props.hands.map((h, i) => ({ h, i, add: handScore(h) })).reverse());
</script>

<template>
  <section v-if="hands.length" class="history">
    <h2 class="section-title">Mani del set</h2>
    <ol>
      <li v-for="{ h, i, add } in history" :key="i">
        <span class="n num">{{ i + 1 }}</span>
        <PlayerAvatar :player="players[h.manoSeat]!" :size="22" />
        <span class="by">{{ players[h.manoSeat]!.name }}</span>
        <span v-if="h.maraffa" class="m">maraffa</span>
        <span class="pts num"><span class="team-a">+{{ add[0] }}</span> <span class="team-b">+{{ add[1] }}</span></span>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.history ol {
  list-style: none;
  margin: 0;
  padding: 0;
}
.history li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 2px;
  border-bottom: 1px solid var(--line);
  font-size: 0.9rem;
}
.history .n {
  width: 22px;
  color: var(--ink-2);
  font-weight: 700;
}
.history .by {
  font-weight: 600;
}
.history .m {
  font-size: 0.72rem;
  font-weight: 800;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--gold-soft);
}
.history .pts {
  margin-left: auto;
  font-weight: 700;
}
</style>
