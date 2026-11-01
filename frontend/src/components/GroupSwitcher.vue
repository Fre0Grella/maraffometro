<script setup lang="ts">
import { ref } from "vue";
import { useCurrentGroup } from "@/composables/group";
import BottomSheet from "./BottomSheet.vue";

/** In the header, for a player in two or more compagnie: which one the tabs show. */
const { groups, current, select } = useCurrentGroup();
const open = ref(false);

function choose(id: string) {
  select(id);
  open.value = false;
}
</script>

<template>
  <button v-if="current" class="switcher" :aria-label="`Compagnia: ${current.name}. Cambia`" @click="open = true">
    <span class="name">{{ current.name }}</span>
    <span aria-hidden="true">▾</span>
  </button>

  <BottomSheet :open="open" title="Compagnia" @close="open = false">
    <ul class="list">
      <li v-for="g in groups" :key="g.id">
        <button class="pick" :aria-pressed="g.id === current?.id" @click="choose(g.id)">
          <span class="check" aria-hidden="true">{{ g.id === current?.id ? "✓" : "" }}</span>
          <span class="who">
            <strong>{{ g.name }}</strong>
            <small class="muted">
              {{ g.memberCount }} giocatori<template v-if="g.rating !== null"> · il tuo punteggio {{ g.rating }}</template>
            </small>
          </span>
        </button>
        <RouterLink :to="`/c/${g.slug}`" class="manage muted" @click="open = false">Gestisci</RouterLink>
      </li>
    </ul>
  </BottomSheet>
</template>

<style scoped>
.switcher {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  padding: 4px 4px 4px 0;
  border: 0;
  background: transparent;
  font-family: var(--display);
  font-weight: 800;
  font-size: 1.3rem;
  letter-spacing: -0.02em;
  color: inherit;
  cursor: pointer;
}
.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 4px;
}
.list li {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: var(--radius-sm);
  background: var(--card);
}
.pick {
  flex: 1;
  display: grid;
  grid-template-columns: 22px 1fr;
  align-items: center;
  gap: 8px;
  min-height: 56px;
  padding: 8px 12px;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.who {
  display: grid;
}
.check {
  font-weight: 800;
}
.manage {
  padding: 8px 14px;
  font-size: 0.85rem;
  font-weight: 700;
}
</style>
