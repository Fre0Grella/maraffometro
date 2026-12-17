<script setup lang="ts">
import { computed, ref } from "vue";
import { HALF_LIFE_DAYS, PROVISIONAL_SETS } from "@maraffometro/shared";
import { useLeaderboard, useLiveMatches, useMatches, useMe, useOpenSearches } from "@/api/queries";
import { useCurrentGroup } from "@/composables/group";
import PlayerAvatar from "@/components/PlayerAvatar.vue";
import MatchCard from "@/components/MatchCard.vue";
import BottomSheet from "@/components/BottomSheet.vue";
import AppFooter from "@/components/AppFooter.vue";
import InstallCard from "@/components/InstallCard.vue";
import { useBoardView } from "@/leaderboard/useBoardView";
import { useLiveMatch } from "@/stores/live";
import LfgCard from "@/components/LfgCard.vue";
import LiveMatchCard from "@/components/LiveMatchCard.vue";
import PushPrompt from "@/components/PushPrompt.vue";

const { data: me } = useMe();
const { current } = useCurrentGroup();
const groupId = computed(() => current.value?.id);
const { data: board, isLoading, error } = useLeaderboard(groupId);
const { data: matches } = useMatches(groupId, 3);
const explain = ref(false);

// Happening now: matches being played, and (for members) searches for players.
const isMember = computed(() => !!me.value?.groups.some((g) => g.id === groupId.value));
const { data: liveMatches } = useLiveMatches(groupId);
const { data: searches } = useOpenSearches(groupId, isMember);
const scoringHere = useLiveMatch();

const boardView = useBoardView(board, () => me.value?.id);
const { shown, offered, view, hidden } = boardView;
/** The dashed-rank legend, only while a dashed rank is on screen. */
const anyProvisionalShown = computed(() => shown.value.some((s) => s.entry.provisional));
</script>

<template>
  <main class="page">
    <div class="head">
      <h1>Classifica</h1>
      <button class="btn small ghost" @click="explain = true">Come funziona?</button>
    </div>

    <InstallCard />
    <PushPrompt v-if="isMember" />

    <section v-if="searches?.length || liveMatches?.length" class="now" aria-label="Adesso">
      <LfgCard v-for="s in searches" :key="s.id" :search="s" />
      <LiveMatchCard v-for="m in liveMatches" :key="m.id" :match="m" :mine="m.id === scoringHere.state?.id" />
    </section>

    <section v-if="me === null && !current" class="empty card">
      <h2>La classifica della tua compagnia</h2>
      <p class="muted">
        Apri il link della compagnia che ti hanno mandato per vedere classifica e partite, oppure accedi per segnarne
        una al tavolo.
      </p>
      <RouterLink to="/login" class="btn">Accedi</RouterLink>
    </section>

    <section v-else-if="me && !current" class="empty card">
      <h2>Ancora nessuna compagnia</h2>
      <p class="muted">
        Una compagnia nasce con la prima partita: siedi i tuoi amici al tavolo e si parte. Se ti hanno mandato il link
        della loro, aprilo per entrare.
      </p>
      <RouterLink to="/new" class="btn">Inizia una partita</RouterLink>
    </section>

    <p v-else-if="me === undefined || isLoading" class="muted">Carico la classifica…</p>
    <p v-else-if="error" class="error">{{ error.message }}</p>

    <section v-else-if="!board?.length" class="empty card">
      <h2>Il tavolo è vuoto</h2>
      <p class="muted">Nessuna partita registrata ancora. La prima classifica nasce dalla prima partita.</p>
      <RouterLink v-if="me" to="/new" class="btn">Inizia una partita</RouterLink>
    </section>

    <template v-else>
      <div v-if="offered" class="view-switch" role="radiogroup" aria-label="Chi mostrare in classifica">
        <button role="radio" :aria-checked="view === 'definitive'" @click="boardView.choose('definitive')">
          Definitivi
        </button>
        <button role="radio" :aria-checked="view === 'all'" @click="boardView.choose('all')">
          Tutti
          <small v-if="view === 'definitive'">({{ hidden === 1 ? "1 provvisorio" : `${hidden} provvisori` }})</small>
        </button>
      </div>
      <ol class="board card">
        <li
          v-for="{ entry: e, rank, podium } in shown"
          :key="e.player.id"
          :class="{ mine: e.player.id === me?.id, provisional: e.provisional }"
        >
          <RouterLink :to="`/players/${e.player.id}`" class="row">
            <span class="rank num" :class="podium" :title="e.provisional ? 'Posizione provvisoria' : undefined">
              {{ rank }}
            </span>
            <PlayerAvatar :player="e.player" :size="40" />
            <span class="who">
              <strong>{{ e.player.name }}</strong>
              <small class="muted">
                <template v-if="e.provisional">
                  <span class="trial">provvisorio · {{ e.setsPlayed }}/{{ PROVISIONAL_SETS }} set</span>
                </template>
                <template v-else>
                  {{ e.setsWon }}–{{ e.setsPlayed - e.setsWon }} set · {{ e.matchesPlayed }} partite
                </template>
              </small>
            </span>
            <span class="score">
              <span class="num rating">{{ e.rating }}</span>
              <small v-if="e.lastChange" class="delta" :class="e.lastChange > 0 ? 'up' : 'down'">
                {{ e.lastChange > 0 ? "▲" : "▼" }}{{ Math.abs(e.lastChange) }}
              </small>
            </span>
          </RouterLink>
        </li>
      </ol>
      <p v-if="anyProvisionalShown" class="legend muted">
        <span class="rank-sample num">4</span> posizione provvisoria: diventa definitiva dopo {{ PROVISIONAL_SETS }} set giocati.
      </p>
    </template>

    <template v-if="matches?.length">
      <div class="head sub">
        <h2 class="section-title">Ultime partite</h2>
        <RouterLink to="/matches" class="muted">Tutte →</RouterLink>
      </div>
      <div class="matches">
        <MatchCard v-for="m in matches" :key="m.id" :match="m" />
      </div>
    </template>

    <AppFooter />

    <BottomSheet :open="explain" title="Come funziona la classifica" @close="explain = false">
      <div class="explain">
        <p>
          Il punteggio stima quanto sei forte <strong>tenendo conto di chi avevi in coppia e contro chi giocavi</strong>.
          Vincere con il più forte del gruppo vale meno che vincere con chi perde sempre.
        </p>
        <p>
          <strong>Giocare tanto non fa salire.</strong> Conta come giochi, non quanto: chi ha poche partite viene tenuto
          vicino alla media (1500) finché i risultati non dicono altro. Compari in classifica dal primo set, ma la tua
          posizione resta provvisoria fino a {{ PROVISIONAL_SETS }} set.
        </p>
        <p>
          Ogni <strong>set</strong> conta; vincerlo largo conta un po' di più (ma 41–0 non vale il triplo di 41–38). I
          set a 51 pesano più di quelli a 31: più mani, meno fortuna. Chiudere la <strong>partita</strong> dà un piccolo
          extra.
        </p>
        <p>
          Le partite vecchie contano via via meno (metà peso dopo {{ HALF_LIFE_DAYS }} giorni), così la classifica segue come si gioca
          adesso.
        </p>
        <p class="muted">
          Sotto il cofano: un modello Bradley–Terry bayesiano ricalcolato su tutta la storia a ogni partita, parente di
          Elo e TrueSkill. <RouterLink to="/formula" @click="explain = false">La formula completa</RouterLink>.
        </p>
      </div>
    </BottomSheet>
  </main>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 8px 0 16px;
}
.head.sub {
  margin: 0;
}
.head.sub .section-title {
  margin-bottom: 10px;
}
h1 {
  font-size: 2.1rem;
}
.empty {
  padding: 28px 20px;
  text-align: center;
  display: grid;
  gap: 10px;
  justify-items: center;
}
.board {
  list-style: none;
  margin: 0;
  padding: 4px;
}
.board li + li {
  border-top: 1px solid var(--line);
}
.row {
  display: grid;
  grid-template-columns: 30px auto 1fr auto;
  align-items: center;
  gap: 12px;
  padding: 10px 10px;
  text-decoration: none;
  border-radius: var(--radius-sm);
}
.mine .row {
  background: var(--gold-soft);
}
.rank {
  text-align: center;
  font-weight: 800;
  font-size: 1.1rem;
  color: var(--ink-2);
}
.rank.gold {
  color: var(--gold);
  font-size: 1.4rem;
}
.rank.silver {
  color: #8f8a83;
  font-size: 1.25rem;
}
.rank.bronze {
  color: #a8693a;
  font-size: 1.2rem;
}
.who {
  display: grid;
  min-width: 0;
}
.who strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.who small {
  font-size: 0.8rem;
}
.score {
  display: grid;
  justify-items: end;
}
.rating {
  font-size: 1.45rem;
  font-weight: 800;
}
.provisional .rank,
.rank-sample {
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1.5px dashed var(--ink-2);
  font-size: 0.95rem;
}
.trial {
  font-weight: 600;
}
.legend {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 10px 4px 0;
  font-size: 0.82rem;
}
.rank-sample {
  flex: none;
  width: 22px;
  height: 22px;
  font-size: 0.75rem;
  font-weight: 800;
  color: var(--ink-2);
}
.now {
  display: grid;
  gap: 10px;
  margin-bottom: 18px;
}
.view-switch {
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  margin: 0 0 10px;
  border-radius: 999px;
  background: var(--paper-2);
}
.view-switch button {
  border: 0;
  border-radius: 999px;
  padding: 6px 14px;
  background: transparent;
  color: var(--ink-2);
  font: inherit;
  font-weight: 700;
  font-size: 0.88rem;
  cursor: pointer;
}
.view-switch button[aria-checked="true"] {
  background: var(--card);
  color: var(--ink);
  box-shadow: var(--shadow);
}
.view-switch small {
  font-weight: 600;
  color: var(--ink-2);
}
.delta {
  font-size: 0.75rem;
  font-weight: 700;
}
.up {
  color: var(--ok);
}
.down {
  color: var(--danger);
}
.matches {
  display: grid;
  gap: 10px;
}
.explain p {
  margin: 0 0 12px;
}
</style>
