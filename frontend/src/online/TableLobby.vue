<!-- The table before the match starts: the link to share, the seats, the target. -->
<script setup lang="ts">
import { computed, ref } from "vue";
import type { Seat } from "@maraffometro/shared";
import { useMe } from "@/api/queries";
import SeatTable from "@/components/SeatTable.vue";
import TargetPicker from "@/components/TargetPicker.vue";
import { useShare } from "@/composables/share";
import type { TableConnection } from "./connection";

const props = defineProps<{ table: TableConnection }>();
const { data: me } = useMe();
const view = computed(() => props.table.state.view!);
const seated = computed(() => view.value.seats.map((id) => (id ? (props.table.state.players[id] ?? null) : null)));
const isOpener = computed(() => me.value?.id === view.value.openerId);
const openerName = computed(() => props.table.state.players[view.value.openerId]?.name ?? "chi ha aperto il tavolo");
const full = computed(() => !view.value.seats.includes(null));

const link = computed(() => `${window.location.origin}/online/${view.value.id}`);
const { copied, share } = useShare();
function invite() {
  share({ title: "Maraffa online", text: "Vieni a fare una Maraffa su Maraffometro", url: link.value });
}

// The opener moves people by tapping one seat, then another.
const selected = ref<Seat | null>(null);
const canPick = (seat: Seat) => isOpener.value && (selected.value !== null || !!view.value.seats[seat]);
function pick(seat: Seat) {
  if (selected.value === null) {
    selected.value = seat;
    return;
  }
  if (selected.value !== seat) props.table.send({ type: "swap", a: selected.value, b: seat });
  selected.value = null;
}
const canRemove = (seat: Seat) => isOpener.value && view.value.seats[seat] !== view.value.openerId;
</script>

<template>
  <section class="page">
    <h1>Tavolo online</h1>
    <div class="invite card">
      <code class="link">{{ link }}</code>
      <button class="btn small" @click="invite">{{ copied ? "Copiato" : "Condividi il link" }}</button>
    </div>

    <SeatTable
      :players="seated"
      :bottom="view.mySeat ?? 0"
      empty-label="Libero"
      :selected="selected"
      :can-pick="canPick"
      :can-remove="canRemove"
      @pick="pick"
      @remove="table.send({ type: 'unseat', seat: $event })"
    >
      <template #default="{ seat }">
        <small v-if="view.seats[seat]" class="muted">
          {{ table.state.online.includes(seat) ? "● c'è" : "○ non c'è" }}
        </small>
      </template>
    </SeatTable>

    <p v-if="isOpener" class="muted hint">Per cambiare posto tocca un giocatore, poi un altro posto.</p>

    <div class="mine">
      <button v-if="view.mySeat === null && !full" class="btn block" @click="table.send({ type: 'sit' })">Siediti</button>
      <p v-else-if="view.mySeat === null" class="muted">Il tavolo è al completo.</p>
      <button
        v-else-if="!isOpener"
        class="btn small ghost"
        @click="table.send({ type: 'unseat', seat: view.mySeat })"
      >
        Alzati
      </button>
    </div>

    <h2 class="section-title">Primo set a</h2>
    <TargetPicker :model-value="view.target" :disabled="!isOpener" @update:model-value="table.send({ type: 'target', target: $event })" />

    <button v-if="isOpener" class="btn block go" :disabled="!full" @click="table.send({ type: 'start' })">
      {{ full ? "Si gioca" : "Aspetta di essere in quattro" }}
    </button>
    <button v-if="isOpener" class="btn block ghost" @click="table.send({ type: 'close' })">Chiudi il tavolo</button>
    <p v-else class="muted hint" role="status">Dà il via {{ openerName }}, quando siete in quattro.</p>
  </section>
</template>

<style scoped>
h1 {
  font-size: 1.7rem;
  margin-bottom: 10px;
}
.invite {
  display: grid;
  gap: 8px;
  justify-items: start;
  padding: 12px;
  margin-bottom: 14px;
}
.link {
  max-width: 100%;
  font-size: 0.8rem;
  overflow-wrap: anywhere;
}
.hint {
  font-size: 0.85rem;
  text-align: center;
}
.mine {
  display: grid;
  justify-items: center;
  margin-top: 12px;
}
.go {
  margin: 18px 0 12px;
  min-height: 56px;
}
</style>
