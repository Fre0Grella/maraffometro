<!-- One player at the table: who they are, their signs, the cards in their hand. -->
<script setup lang="ts">
import PlayerAvatar from "@/components/PlayerAvatar.vue";
import DeckCard from "./DeckCard.vue";
import type { Person } from "./layout";

defineProps<{
  person: Person;
  mano: boolean;
  dealer: boolean;
  thinking: boolean;
  away: boolean;
  /** Cards held, shown as small backs; left out for myself. */
  cards?: number;
  inline?: boolean;
}>();
</script>

<template>
  <div class="seat" :class="{ inline }">
    <PlayerAvatar :player="person" :size="inline ? 28 : 38" />
    <span class="name">{{ person.name }}</span>
    <span v-if="mano || dealer" class="signs">
      <span v-if="mano" class="sign">di mano</span>
      <span v-if="dealer" class="sign">mazziere</span>
    </span>
    <span v-if="away" class="state">sta tornando…</span>
    <span v-else-if="thinking" class="state">sta pensando…</span>
    <span v-if="cards" class="backs" role="img" :aria-label="`${cards} carte`">
      <span v-for="i in cards" :key="i"><DeckCard :card="null" /></span>
    </span>
  </div>
</template>

<style scoped>
.seat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 0;
  max-width: 100%;
  text-align: center;
}
.seat.inline {
  flex-direction: row;
  justify-content: center;
  gap: 8px;
}
.name {
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-weight: 700;
  font-size: 0.85rem;
}
.signs {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 3px;
}
.sign {
  padding: 0 6px;
  border-radius: 999px;
  background: #e2b04a;
  color: #2a1f17;
  font-size: 0.68rem;
  font-weight: 700;
}
.state {
  font-size: 0.72rem;
  font-style: italic;
}
.backs {
  display: flex;
  padding-left: 8px;
}
.backs > span {
  width: 14px;
  margin-left: -8px;
}
</style>
