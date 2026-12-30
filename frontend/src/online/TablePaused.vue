<!-- Over the table while the match is on hold: who is back, who is ready. -->
<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { SEATS, type Seat } from "@maraffometro/shared";
import PlayerChip from "@/components/PlayerChip.vue";
import type { TableConnection } from "./connection";
import EndVote from "./EndVote.vue";

const props = defineProps<{ table: TableConnection }>();
const view = computed(() => props.table.state.view!);
const imReady = computed(() => view.value.mySeat !== null && !!view.value.paused?.ready.includes(view.value.mySeat));
function status(seat: Seat) {
  if (view.value.paused?.ready.includes(seat)) return "pronto";
  return props.table.state.online.includes(seat) ? "c'è" : "non c'è";
}

const box = ref<HTMLElement>();
onMounted(() => box.value?.focus());
</script>

<template>
  <div class="paused">
    <section ref="box" class="box card" role="dialog" aria-modal="true" aria-labelledby="paused-title" tabindex="-1">
      <header>
        <h2 id="paused-title">Partita in pausa</h2>
        <slot />
      </header>
      <ul>
        <li v-for="s in SEATS" :key="s">
          <PlayerChip v-if="table.state.players[view.seats[s]!]" :player="table.state.players[view.seats[s]!]!" />
          <span class="status" :class="{ muted: status(s) !== 'pronto' }">{{ status(s) }}</span>
        </li>
      </ul>
      <button class="btn block" :disabled="imReady" @click="table.send({ type: 'resume' })">
        {{ imReady ? "Aspetto gli altri…" : "Riprendi" }}
      </button>
      <p class="muted">Le carte restano come sono per 7 giorni. Se non la riprendete, non conta.</p>
      <EndVote :table="table" />
      <RouterLink to="/" class="muted home">Torna alla home</RouterLink>
    </section>
  </div>
</template>

<style scoped>
.paused {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: grid;
  overflow: auto;
  padding: 16px;
  background: rgba(20, 14, 10, 0.6);
}
.box {
  display: grid;
  gap: 10px;
  width: 100%;
  max-width: 420px;
  margin: auto;
  padding: 18px 16px;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
ul {
  list-style: none;
  margin: 0;
  padding: 0;
}
li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 34px;
}
.status {
  flex: none;
  font-weight: 700;
  font-size: 0.9rem;
}
p {
  margin: 0;
  font-size: 0.9rem;
}
.home {
  text-align: center;
  font-weight: 600;
}
</style>
