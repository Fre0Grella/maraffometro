<script setup lang="ts">
import { computed, watch } from "vue";
import { ApiError } from "@/api/client";
import { useJoinGroup, useOnlineTable } from "@/api/queries";
import { useCurrentGroup } from "@/composables/group";
import { noteTable } from "@/composables/openTable";
import TableSession from "@/online/TableSession.vue";

/** The page behind an online table's link: may you sit down, then the table itself. */
const props = defineProps<{ id: string }>();
const { data: table, error, refetch } = useOnlineTable(() => props.id);
const { view } = useCurrentGroup();
const join = useJoinGroup();
const gone = computed(() => error.value instanceof ApiError && error.value.code === "online_not_found");
watch(gone, (now) => now && noteTable(props.id, false), { immediate: true });

function doJoin() {
  join.mutate(table.value!.group.slug, {
    onSuccess: (group) => {
      view(group);
      refetch();
    },
  });
}
</script>

<template>
  <TableSession v-if="!gone && table?.member" :id="id" :key="id" />

  <main v-else class="page gate">
    <template v-if="gone">
      <h1>Tavolo non trovato</h1>
      <RouterLink :to="`/matches/${id}`" class="btn">Forse è già finita: guarda la partita</RouterLink>
    </template>
    <template v-else-if="table">
      <h1>Ti hanno invitato a giocare</h1>
      <p>Il tavolo è della compagnia «{{ table.group.name }}»: entra per sederti.</p>
      <p v-if="join.error.value" class="error" role="alert">{{ join.error.value.message }}</p>
      <button class="btn" :disabled="join.isPending.value" @click="doJoin">Unisciti</button>
    </template>
    <p v-else-if="error" class="error" role="alert">{{ error.message }}</p>
    <p v-else class="muted" role="status">Carico…</p>
    <RouterLink to="/" class="btn ghost">Vai alla home</RouterLink>
  </main>
</template>

<style scoped>
.gate {
  display: grid;
  gap: 14px;
  justify-items: center;
  padding-top: 40px;
  text-align: center;
}
.gate p {
  margin: 0;
}
</style>
