<script setup lang="ts">
import { computed } from "vue";
import { pairsOf, type LiveMatchDTO } from "@maraffometro/shared";
import { ago } from "@/composables/time";
import PlayerAvatar from "./PlayerAvatar.vue";

/** A match being played right now. `mine`: scored on this phone, so it opens the table. */
const props = defineProps<{ match: LiveMatchDTO; mine?: boolean }>();

const teams = computed(() => pairsOf(props.match.seats));
</script>

<template>
  <component :is="mine ? 'RouterLink' : 'article'" :to="mine ? '/table' : undefined" class="live card">
    <div class="meta">
      <span class="dot" aria-hidden="true" />
      <strong>In corso</strong>
      <span class="muted">· aggiornata {{ ago(match.updatedAt) }}</span>
      <span v-if="mine" class="open">Al tavolo →</span>
    </div>
    <div class="body">
      <div v-for="(team, t) in teams" :key="t" class="side" :class="`t${t}`">
        <div class="avatars">
          <PlayerAvatar v-for="p in team" :key="p.id" :player="p" :size="28" />
        </div>
        <div class="names">{{ team.map((p) => p.name).join(" & ") }}</div>
        <div class="points num" :aria-label="match.current ? `${match.current.points[t]} punti` : undefined">
          {{ match.current?.points[t] ?? "–" }}
        </div>
        <div class="sets num" :aria-label="`${match.setsWon[t]} set`">{{ match.setsWon[t] }}</div>
      </div>
    </div>
    <p class="foot muted">
      <template v-if="match.current">set a {{ match.current.target }} · </template>
      {{ match.hands === 1 ? "1 mano" : `${match.hands} mani` }} · segna {{ match.recorder.name }}
    </p>
  </component>
</template>

<style scoped>
.live {
  display: block;
  padding: 12px 14px;
  text-decoration: none;
  border-left: 4px solid var(--ok);
}
.meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.82rem;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ok);
  animation: pulse 2s ease-in-out infinite;
}
@keyframes pulse {
  50% {
    opacity: 0.35;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dot {
    animation: none;
  }
}
.open {
  margin-left: auto;
  font-weight: 700;
  color: var(--ok);
}
.body {
  display: grid;
  gap: 6px;
  margin: 8px 0 6px;
}
.side {
  display: grid;
  grid-template-columns: auto 1fr auto 2ch;
  align-items: center;
  gap: 10px;
}
.avatars {
  display: flex;
}
.avatars > :last-child {
  margin-left: -8px;
}
.names {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.points {
  font-size: 1.35rem;
  font-weight: 800;
}
.t0 .points {
  color: var(--team-a);
}
.t1 .points {
  color: var(--team-b);
}
.sets {
  text-align: center;
  font-weight: 800;
  color: var(--ink-2);
  border-left: 1px solid var(--line);
}
.foot {
  margin: 0;
  font-size: 0.8rem;
}
</style>
