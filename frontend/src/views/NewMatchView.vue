<script setup lang="ts">
import { computed, ref, watch, watchEffect } from "vue";
import { useRoute, useRouter } from "vue-router";
import { suggestGroup, type PlayerDTO, type Seat, type SetTarget } from "@maraffometro/shared";
import { useMe, useOnlineTable, useOpenTable, usePlayers, useSearch } from "@/api/queries";
import { openTable } from "@/composables/openTable";
import { online } from "@/composables/pwa";
import { useCurrentGroup } from "@/composables/group";
import { useLiveMatch, type MatchGroup } from "@/stores/live";
import BottomSheet from "@/components/BottomSheet.vue";
import SeatTable from "@/components/SeatTable.vue";
import TargetPicker from "@/components/TargetPicker.vue";
import PlayerPicker from "@/components/PlayerPicker.vue";
import LfgStartSheet from "@/components/LfgStartSheet.vue";

const route = useRoute();
const router = useRouter();
const live = useLiveMatch();
const { data: me } = useMe();
const { data: players } = usePlayers();
const { groups } = useCurrentGroup();

const seats = ref<(PlayerDTO | null)[]>([null, null, null, null]);
const target = ref<SetTarget>(41);
const picking = ref<Seat | null>(null);

// Sit the signed-in player at the bottom of the table to start with.
watchEffect(() => {
  if (me.value && !seats.value.some((s) => s !== null)) seats.value[0] = me.value;
});

// ── Which compagnia ─────────────────────────────────────────────────────
// Follows who is seated (the compagnia most of them are in; on a tie, the
// most recent) until the player picks one by hand. See docs/design/compagnie.md.
const picked = ref<MatchGroup | null>(null);
const choosingGroup = ref(false);
const newGroupName = ref("");

const memberships = computed(() => {
  const byId = new Map((players.value ?? []).map((p) => [p.id, p.groupIds]));
  return seats.value
    .filter((s): s is PlayerDTO => s !== null)
    .map((s) => (s.id === me.value?.id ? groups.value.map((g) => g.id) : (byId.get(s.id) ?? [])));
});
const suggested = computed(() => suggestGroup(groups.value, memberships.value));
const group = computed<MatchGroup | null>(() => {
  if (picked.value) return picked.value;
  if (suggested.value) return { groupId: suggested.value.id };
  return me.value ? { newGroup: `Compagnia di ${me.value.name}`.slice(0, 40) } : null;
});
const groupLabel = computed(() => {
  const g = group.value;
  if (!g) return "";
  return "newGroup" in g ? g.newGroup : (groups.value.find((x) => x.id === g.groupId)?.name ?? "");
});
const isNew = computed(() => !!group.value && "newGroup" in group.value);
const pickerGroup = computed(() => (group.value && "groupId" in group.value ? group.value.groupId : null));

function pickGroup(g: MatchGroup) {
  picked.value = g;
  choosingGroup.value = false;
  newGroupName.value = "";
}

const ready = computed(() => seats.value.every((s) => s !== null));
const seated = computed(() => seats.value.filter((s): s is PlayerDTO => s !== null));
const seatedIds = computed(() => seated.value.map((s) => s.id));
const meSeated = computed(() => !!me.value && seatedIds.value.includes(me.value.id));

function pick(p: PlayerDTO) {
  if (picking.value !== null) seats.value[picking.value] = p;
  picking.value = null;
}

function clear(seat: Seat) {
  seats.value[seat] = null;
}

function swapPartners() {
  // Swap the two players on the right and left: the other way to split the four into pairs.
  const s = seats.value;
  [s[1], s[3]] = [s[3]!, s[1]!];
}

function rotatePairs() {
  // Different pairs: whoever sits right of the bottom player becomes their partner.
  const s = seats.value;
  [s[1], s[2]] = [s[2]!, s[1]!];
}

// ── Looking for who's missing ───────────────────────────────────────────
// With empty seats, the players already at the table call the compagnia.
// See docs/design/lfg.md.
const searching = ref(false);
/** The player is seated, a seat is free, and the compagnia exists (a new one starts only with its first match). */
const canSearch = computed(() => meSeated.value && !ready.value && !!pickerGroup.value);

// Back from a full search (`?lfg=`): its table, in its compagnia.
// Applied once: a later refetch must not undo seats moved by hand.
const fromSearch = useSearch(() => (typeof route.query.lfg === "string" ? route.query.lfg : undefined));
const stopPrefill = watch(
  () => fromSearch.data.value,
  (s) => {
    if (!s?.mine || s.status !== "full") return;
    seats.value = s.seats.map((x) => x.player);
    picked.value = { groupId: s.group.id };
    queueMicrotask(() => stopPrefill());
  },
  { immediate: true },
);

// ── Online ──────────────────────────────────────────────────────────────
// A table of its own: friends sit down from the link. See docs/design/online-matches.md.
const newTable = useOpenTable();
const { data: oldTable } = useOnlineTable(() => openTable.value ?? "", () => !!openTable.value);
function playOnline() {
  // Still alone at the table opened before: back to that one.
  const old = oldTable.value;
  if (old && !old.over && !old.others && old.group.id === pickerGroup.value) return router.push(`/online/${old.id}`);
  if (pickerGroup.value) newTable.mutate(pickerGroup.value, { onSuccess: ({ id }) => router.push(`/online/${id}`) });
}

function start() {
  if (!ready.value) return;
  live.start(seats.value as [PlayerDTO, PlayerDTO, PlayerDTO, PlayerDTO], target.value, group.value ?? undefined);
  router.replace("/table");
}
</script>

<template>
  <main class="page">
    <h1>Nuova partita</h1>

    <section v-if="live.active" class="resume card">
      <p><strong>C'è già una partita in corso</strong> su questo telefono.</p>
      <div class="row">
        <RouterLink to="/table" class="btn small">Riprendi</RouterLink>
        <button class="btn small danger" @click="live.discard()">Scartala</button>
      </div>
    </section>

    <template v-else>
      <p class="muted lead">
        Tocca un posto per sedere un giocatore. I compagni stanno uno di fronte all'altro. Chi ha il 4 di denari lo
        dirai dopo aver dato le carte.
      </p>

      <button v-if="group" class="group-chip" :aria-label="`Compagnia: ${groupLabel}. Cambia`" @click="choosingGroup = true">
        <span class="k">{{ isNew ? "Nuova compagnia" : "Compagnia" }}</span>
        <strong>{{ groupLabel }}</strong>
        <span aria-hidden="true">▾</span>
      </button>

      <SeatTable :players="seats" @pick="picking = $event" @remove="clear" />

      <div class="tools">
        <button class="btn small ghost" :disabled="!ready" @click="rotatePairs">Cambia coppie</button>
        <button class="btn small ghost" :disabled="!ready" @click="swapPartners">Scambia destra/sinistra</button>
      </div>

      <h2 class="section-title">Primo set a</h2>
      <TargetPicker v-model="target" />
      <p class="muted hint">La lunghezza dei set successivi la scegli alla fine di ognuno.</p>

      <p v-if="ready && !meSeated" class="error">Per registrare la partita devi essere seduto al tavolo.</p>
      <button class="btn block go" :disabled="!ready || !meSeated" @click="start">Si gioca</button>
      <template v-if="canSearch">
        <button class="btn block ghost search" :disabled="!online" @click="searching = true">Cerca chi manca</button>
        <p class="muted hint">
          {{ online ? "Avvisa la compagnia che mancano giocatori, al tavolo o online." : "Serve la connessione per cercare giocatori." }}
        </p>
      </template>
      <template v-if="pickerGroup">
        <button class="btn block ghost online" :disabled="!online || newTable.isPending.value" @click="playOnline">
          Gioca online
        </button>
        <p v-if="newTable.error.value" class="error" role="alert">{{ newTable.error.value.message }}</p>
        <p class="muted hint">
          {{ online ? "Ognuno dal suo telefono, con le carte: mandi il link agli altri." : "Serve la connessione per giocare online." }}
        </p>
      </template>
    </template>

    <BottomSheet :open="choosingGroup" title="In quale compagnia?" @close="choosingGroup = false">
      <ul class="groups">
        <li v-for="g in groups" :key="g.id">
          <button :aria-pressed="pickerGroup === g.id" @click="pickGroup({ groupId: g.id })">
            <span class="check" aria-hidden="true">{{ pickerGroup === g.id ? "✓" : "" }}</span>
            <strong>{{ g.name }}</strong>
            <small class="muted">{{ g.memberCount }} giocatori</small>
          </button>
        </li>
      </ul>
      <form class="new-group" @submit.prevent="newGroupName.trim() && pickGroup({ newGroup: newGroupName.trim() })">
        <label class="field">
          Nuova compagnia
          <input v-model="newGroupName" maxlength="40" placeholder="Pallavolo, Bar Centrale…" />
        </label>
        <button class="btn" :disabled="!newGroupName.trim()">Crea</button>
      </form>
      <p class="muted hint">Nasce con questa partita: chi siede al tavolo ne fa parte.</p>
    </BottomSheet>

    <LfgStartSheet
      v-if="pickerGroup"
      :open="searching"
      :group-id="pickerGroup"
      :group-name="groupLabel"
      :present="seated"
      @close="searching = false"
    />

    <PlayerPicker
      :open="picking !== null"
      :group-id="pickerGroup"
      :exclude="seatedIds"
      :title="picking === null ? '' : `Chi siede ${['in basso', 'a destra', 'in alto', 'a sinistra'][picking]}?`"
      @close="picking = null"
      @pick="pick"
    />
  </main>
</template>

<style scoped>
h1 {
  font-size: 2rem;
  margin: 8px 0 6px;
}
.lead {
  margin: 0 0 14px;
}
.group-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  max-width: 100%;
  margin: 0 0 16px;
  padding: 8px 14px;
  border: 1.5px solid var(--line);
  border-radius: 999px;
  background: var(--card);
  cursor: pointer;
}
.group-chip .k {
  font-size: 0.72rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--ink-2);
}
.group-chip strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.groups {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 4px;
}
.groups button {
  display: grid;
  grid-template-columns: 22px 1fr auto;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 52px;
  padding: 8px 12px;
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--card);
  text-align: left;
  cursor: pointer;
}
.check {
  font-weight: 800;
}
.new-group {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  margin-top: 16px;
}
.new-group .field {
  flex: 1;
}
.resume {
  padding: 16px;
  margin-top: 16px;
}
.resume .row {
  display: flex;
  gap: 10px;
}
.tools {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 14px;
}
.hint {
  font-size: 0.85rem;
}
.search,
.online {
  margin-top: 10px;
}
.go {
  margin-top: 18px;
  min-height: 56px;
  font-size: 1.1rem;
  background: var(--team-a);
  border-color: var(--team-a);
  color: #fff;
}
</style>
