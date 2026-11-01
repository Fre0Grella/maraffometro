<script setup lang="ts">
import { computed } from "vue";
import { useMatches, useMe } from "@/api/queries";
import { useCurrentGroup } from "@/composables/group";
import MatchCard from "@/components/MatchCard.vue";

const { data: me } = useMe();
const { current } = useCurrentGroup();
const { data: matches, isLoading, error } = useMatches(computed(() => current.value?.id), 50);
</script>

<template>
  <main class="page">
    <h1>Partite</h1>
    <p v-if="me === null && !current" class="muted">
      Apri il link della tua compagnia, o <RouterLink to="/login">accedi</RouterLink>, per vederne le partite.
    </p>
    <p v-else-if="me && !current" class="muted">Ancora nessuna partita: la prima fa nascere la tua compagnia.</p>
    <p v-else-if="me === undefined || isLoading" class="muted">Carico…</p>
    <p v-else-if="error" class="error">{{ error.message }}</p>
    <p v-else-if="!matches?.length" class="muted">Ancora nessuna partita.</p>
    <div v-else class="list">
      <MatchCard v-for="m in matches" :key="m.id" :match="m" />
    </div>
  </main>
</template>

<style scoped>
h1 {
  font-size: 2rem;
  margin: 8px 0 16px;
}
.list {
  display: grid;
  gap: 10px;
}
</style>
