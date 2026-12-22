<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { LFG_PLACE_MAX, TABLE_SEATS, answerText, missingText, playersText } from "@maraffometro/shared";
import { useMe, useSearch, useSetPlace, useStopSearch, useTake } from "@/api/queries";
import { ago, within } from "@/composables/time";
import LfgReplyForm from "@/components/LfgReplyForm.vue";
import PlayerAvatar from "@/components/PlayerAvatar.vue";

/**
 * A search for players: answering it or, for whoever started it, filling the
 * table. What a push notification opens. See docs/design/lfg.md.
 */
const props = defineProps<{ id: string }>();

const { data: me } = useMe();
const { data: search, error } = useSearch(() => props.id);
const take = useTake();
const stop = useStopSearch();
const setPlace = useSetPlace();

const open = computed(() => search.value?.status === "open");
const mine = computed(() => !!search.value?.mine);
const myReply = computed(() => search.value?.replies.find((r) => r.player.id === me.value?.id) ?? null);
const emptySeats = computed(() => Math.max(0, TABLE_SEATS - (search.value?.seats.length ?? 0)));
const actionError = computed(() => take.error.value ?? stop.error.value ?? setPlace.error.value);

/** The table an online search opened, for those who have a seat at it. */
const atOnlineTable = computed(() => {
  const s = search.value;
  return !!s?.online && s.status === "full" && s.seats.some((x) => x.player.id === me.value?.id);
});
const router = useRouter();
// It filled up under our eyes: straight to the table.
watch(
  () => search.value?.status,
  (now, before) => {
    if (before === "open" && now === "full" && atOnlineTable.value) router.replace(`/online/${props.id}`);
  },
);

/** Once it's over: what happened, to whoever is looking. */
const outcome = computed(() => {
  const s = search.value;
  if (!s || s.status === "open") return null;
  if (s.status === "full") {
    if (atOnlineTable.value) return { kind: "full", text: "Siete in quattro: il tavolo online è aperto!" };
    if (mine.value) return { kind: "full", text: "Tavolo al completo: si gioca!" };
    if (myReply.value?.taken) {
      return { kind: "full", text: `Sei dentro! ${s.searcher.name} ti aspetta${s.place ? ` ${s.place}` : ""}.` };
    }
    return { kind: "closed", text: `Tavolo al completo: ${s.searcher.name} ha trovato tutti.` };
  }
  if (s.status === "stopped") {
    return { kind: "closed", text: mine.value ? "Hai fermato la ricerca." : `${s.searcher.name} ha smesso di cercare.` };
  }
  return { kind: "closed", text: "Ricerca scaduta." };
});

// Where: the searcher may change it while the search is open.
const editingPlace = ref(false);
const place = ref("");
watch(
  () => search.value?.place,
  (p) => {
    if (!editingPlace.value) place.value = p ?? "";
  },
  { immediate: true },
);
async function savePlace() {
  await setPlace.mutateAsync({ id: props.id, place: place.value.trim() });
  editingPlace.value = false;
}
</script>

<template>
  <main class="page">
    <p v-if="error" class="error">{{ error.message }}</p>
    <p v-else-if="!search" class="muted">Carico la ricerca…</p>

    <template v-else>
      <header class="head">
        <PlayerAvatar :player="search.searcher" :size="48" />
        <div>
          <h1>
            {{ mine ? "Cerchi" : `${search.searcher.name} cerca` }}
            {{ open ? playersText(search.missing) : "giocatori" }}
          </h1>
          <p class="muted">
            <template v-if="search.online">Online · </template><template v-else-if="search.place">{{ search.place }} · </template>{{ search.group.name }} ·
            {{ ago(search.createdAt) }}
          </p>
        </div>
      </header>

      <p v-if="outcome" class="outcome" :class="outcome.kind" role="status">{{ outcome.text }}</p>

      <section class="table card" aria-label="Il tavolo">
        <div class="seats">
          <span v-for="s in search.seats" :key="s.player.id" class="seat" :class="{ taken: s.taken }">
            <PlayerAvatar :player="s.player" :size="40" />
            <small>{{ s.player.name }}</small>
          </span>
          <span v-for="n in emptySeats" :key="`empty-${n}`" class="seat">
            <span class="hole" aria-hidden="true">?</span>
            <small class="muted">libero</small>
          </span>
        </div>
        <p v-if="open" class="missing" role="status">
          <strong>{{ missingText(search.missing) }}</strong>
          <span class="muted"> · scade {{ within(search.expiresAt) }}</span>
          <span v-if="mine" class="muted">
            ·
            {{
              search.called === 0
                ? "nessuno ha le notifiche attive: la vedono in app"
                : search.called === 1
                  ? "notifica a 1 persona"
                  : `notifica a ${search.called} persone`
            }}
          </span>
        </p>
      </section>

      <RouterLink v-if="atOnlineTable" :to="`/online/${search.id}`" class="btn block go">Vai al tavolo</RouterLink>
      <RouterLink v-else-if="mine && search.status === 'full'" :to="`/new?lfg=${search.id}`" class="btn block go">
        Inizia la partita
      </RouterLink>

      <template v-if="mine && open">
        <form v-if="editingPlace" class="place" @submit.prevent="savePlace">
          <label class="field">
            Dove siete?
            <input v-model="place" :maxlength="LFG_PLACE_MAX" placeholder="al bar, in Poli…" />
          </label>
          <button class="btn small" :disabled="setPlace.isPending.value">Salva</button>
        </form>
        <div class="tools">
          <button v-if="!editingPlace && !search.online" class="btn small ghost" @click="editingPlace = true">
            {{ search.place ? "Cambia il posto" : "Aggiungi dove siete" }}
          </button>
          <button class="btn small danger" :disabled="stop.isPending.value" @click="stop.mutate(search.id)">
            Ferma la ricerca
          </button>
        </div>
      </template>

      <LfgReplyForm v-if="!mine && open" :search-id="search.id" :current="myReply" />

      <p v-if="actionError" class="error">{{ actionError.message }}</p>

      <h2 class="section-title">Risposte</h2>
      <p v-if="!search.replies.length" class="muted">
        {{ open ? "Ancora nessuna risposta: la pagina si aggiorna da sola." : "Nessuno ha risposto." }}
      </p>
      <ul v-else class="replies card">
        <li v-for="r in search.replies" :key="r.player.id" :class="r.answer ?? 'note'">
          <PlayerAvatar :player="r.player" :size="36" />
          <span class="who">
            <strong>{{ r.player.name }}</strong>
            <span class="said">
              {{ answerText(r) }}<template v-if="r.comment"> · “{{ r.comment }}”</template>
            </span>
            <small class="muted">{{ ago(r.updatedAt) }}</small>
          </span>
          <template v-if="mine && open && (r.answer === 'yes' || r.answer === 'later')">
            <button
              v-if="r.taken"
              class="btn small ghost"
              :disabled="take.isPending.value"
              @click="take.mutate({ id: search.id, playerId: r.player.id, undo: true })"
            >
              Togli
            </button>
            <button
              v-else
              class="btn small"
              :disabled="take.isPending.value || search.missing === 0"
              @click="take.mutate({ id: search.id, playerId: r.player.id })"
            >
              Prendi
            </button>
          </template>
          <span v-else-if="r.taken" class="in">al tavolo</span>
        </li>
      </ul>
    </template>
  </main>
</template>

<style scoped>
.head {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 12px;
  align-items: center;
  margin: 8px 0 14px;
}
h1 {
  font-size: 1.6rem;
  margin: 0;
}
.head p {
  margin: 2px 0 0;
}
.outcome {
  margin: 0 0 14px;
  padding: 12px 14px;
  border-radius: var(--radius-sm);
  font-weight: 700;
  background: var(--paper-2);
}
.outcome.full {
  background: var(--team-b-soft);
  color: var(--team-b);
}
.table {
  padding: 14px;
  margin-bottom: 14px;
}
.seats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  text-align: center;
}
.seat {
  display: grid;
  justify-items: center;
  gap: 4px;
  min-width: 0;
}
.seat small {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.seat.taken small {
  font-weight: 700;
  color: var(--ok);
}
.hole {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 2px dashed var(--line);
  color: var(--ink-2);
  font-weight: 800;
}
.missing {
  margin: 12px 0 0;
  text-align: center;
}
.go {
  margin-bottom: 14px;
}
.place {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 8px;
  align-items: end;
  margin-bottom: 10px;
}
.tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}
.replies {
  list-style: none;
  margin: 0;
  padding: 4px;
}
.replies li {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 10px;
  padding: 10px;
}
.replies li + li {
  border-top: 1px solid var(--line);
}
.who {
  display: grid;
  min-width: 0;
}
.said {
  font-size: 0.92rem;
}
.yes .said {
  color: var(--ok);
  font-weight: 600;
}
.later .said {
  color: var(--gold);
  font-weight: 600;
}
.no {
  opacity: 0.65;
}
.in {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--ok);
}
</style>
