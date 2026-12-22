<script setup lang="ts">
import { missingText, playersText, type LfgDTO } from "@maraffometro/shared";
import { ago } from "@/composables/time";
import PlayerAvatar from "./PlayerAvatar.vue";

/** An open search on the home page: for those without notifications, and for the searcher to get back to it. */
defineProps<{ search: LfgDTO }>();
</script>

<template>
  <RouterLink :to="`/lfg/${search.id}`" class="lfg card">
    <PlayerAvatar :player="search.searcher" :size="40" />
    <span class="text">
      <strong v-if="search.mine">La tua ricerca · {{ missingText(search.missing).toLowerCase() }}</strong>
      <strong v-else>{{ search.searcher.name }} cerca {{ playersText(search.missing) }}</strong>
      <small class="muted">
        <template v-if="search.online">Online · </template><template v-else-if="search.place">{{ search.place }} · </template>{{ ago(search.createdAt) }}
      </small>
    </span>
    <span class="go">{{ search.mine ? "Apri" : "Rispondi" }} →</span>
  </RouterLink>
</template>

<style scoped>
.lfg {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  text-decoration: none;
  border-left: 4px solid var(--gold);
}
.text {
  display: grid;
  min-width: 0;
}
.text strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.go {
  font-weight: 700;
  color: var(--gold);
}
</style>
