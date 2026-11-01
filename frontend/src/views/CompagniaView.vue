<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import type { PlayerDTO } from "@maraffometro/shared";
import {
  useAdminRemove,
  useGroup,
  useJoinGroup,
  useMe,
  useProposeRemoval,
  useRenameGroup,
  useVoteRemoval,
} from "@/api/queries";
import { rememberPendingGroup, useCurrentGroup } from "@/composables/group";
import PlayerChip from "@/components/PlayerChip.vue";

/**
 * The page behind a compagnia's invite link: who's in it, for anyone; the
 * way in; for members, the link to share, renaming and removal votes. Nobody
 * owns it.
 */
const props = defineProps<{ slug: string }>();
const router = useRouter();
const { data: me } = useMe();
const { data: group, isLoading, error } = useGroup(() => props.slug);
const { view } = useCurrentGroup();

const join = useJoinGroup();
const rename = useRenameGroup();
const propose = useProposeRemoval();
const vote = useVoteRemoval();
const adminRemove = useAdminRemove();

// Signed out, the link is how the device learns which compagnia to show.
watch(
  [group, me],
  ([g, player]) => {
    if (g && player === null) view(g);
  },
  { immediate: true },
);

const link = computed(() => `${window.location.origin}/c/${props.slug}`);

function signIn() {
  rememberPendingGroup(props.slug);
  router.push("/login");
}

async function doJoin() {
  const g = await join.mutateAsync(props.slug);
  view(g);
  router.push("/");
}

function showBoard() {
  if (group.value) view(group.value);
  router.push("/");
}

// ── Invite ──────────────────────────────────────────────────────────────
const copied = ref(false);
async function share() {
  const text = `Entra nella compagnia «${group.value?.name}» su Maraffometro`;
  try {
    if (navigator.share) {
      await navigator.share({ title: group.value?.name, text, url: link.value });
      return;
    }
    await navigator.clipboard.writeText(link.value);
    copied.value = true;
    setTimeout(() => (copied.value = false), 2000);
  } catch {
    // Share sheet dismissed, or no clipboard: the link is on screen anyway.
  }
}

// ── Rename ──────────────────────────────────────────────────────────────
const editing = ref(false);
const newName = ref("");
function startRename() {
  newName.value = group.value?.name ?? "";
  editing.value = true;
}
async function doRename() {
  const name = newName.value.trim();
  if (!name) return;
  await rename.mutateAsync({ slug: props.slug, name });
  editing.value = false;
}

// ── Removal ─────────────────────────────────────────────────────────────
const confirming = ref<string | null>(null);
const underVote = computed(() => new Set(group.value?.removals.map((r) => r.target.id) ?? []));
const canPropose = (p: PlayerDTO) =>
  !!group.value?.canManage && p.id !== me.value?.id && !underVote.value.has(p.id);

async function doPropose(playerId: string) {
  await propose.mutateAsync({ slug: props.slug, playerId });
  confirming.value = null;
}
async function doAdminRemove(playerId: string) {
  await adminRemove.mutateAsync({ slug: props.slug, playerId });
  confirming.value = null;
}
const failure = computed(
  () => join.error.value ?? rename.error.value ?? propose.error.value ?? vote.error.value ?? adminRemove.error.value,
);
</script>

<template>
  <main class="page">
    <p v-if="isLoading" class="muted">Carico…</p>
    <p v-else-if="error" class="error">{{ error.message }}</p>

    <template v-else-if="group">
      <header class="hero">
        <span class="label">Compagnia</span>
        <form v-if="editing" class="rename" @submit.prevent="doRename">
          <input v-model="newName" maxlength="40" aria-label="Nuovo nome" required />
          <button class="btn small" :disabled="rename.isPending.value">Salva</button>
          <button type="button" class="btn small ghost" @click="editing = false">Annulla</button>
        </form>
        <h1 v-else>{{ group.name }}</h1>
        <p class="muted">{{ group.memberCount }} giocatori</p>
      </header>

      <p v-if="failure" class="error">{{ failure.message }}</p>

      <!-- Outside -->
      <section v-if="group.membership === 'removed'" class="card note">
        <p>Sei stato rimosso da questa compagnia.</p>
      </section>
      <section v-else-if="group.membership === 'none'" class="card note">
        <p>Entra per giocare con loro: le tue partite qui finiranno nella loro classifica.</p>
        <div class="row">
          <button v-if="me" class="btn" :disabled="join.isPending.value" @click="doJoin">Unisciti</button>
          <button v-else-if="me === null" class="btn" @click="signIn">Accedi ed entra</button>
          <button class="btn ghost" @click="showBoard">Vedi la classifica</button>
        </div>
      </section>

      <template v-if="group.membership !== 'removed' || group.canAdminRemove">
        <div v-if="group.membership === 'member'" class="actions">
          <button class="btn" @click="showBoard">Vedi la classifica</button>
          <button v-if="group.canManage && !editing" class="btn ghost" @click="startRename">Rinomina</button>
        </div>

        <section v-if="group.membership === 'member'" class="invite card">
          <h2 class="section-title">Invita</h2>
          <p class="muted">
            Chi apre questo link può entrare. Oppure siedilo al tavolo: chi gioca una partita qui ne fa parte.
          </p>
          <code class="link">{{ link }}</code>
          <button class="btn small" @click="share">{{ copied ? "Copiato" : "Condividi il link" }}</button>
        </section>

        <template v-if="group.removals.length">
          <h2 class="section-title">Votazioni in corso</h2>
          <div class="votes">
            <div v-for="r in group.removals" :key="r.id" class="vote card">
              <p>
                <strong>{{ r.proposedBy.name }}</strong> propone di rimuovere <strong>{{ r.target.name }}</strong>.
                <span class="muted">Sì {{ r.yes }} su {{ r.needed }} necessari · {{ r.eligible }} votanti</span>
              </p>
              <div v-if="r.canVote" class="row">
                <button
                  class="btn small"
                  :class="{ ghost: r.myVote !== 'yes' }"
                  :disabled="vote.isPending.value"
                  @click="vote.mutate({ slug, id: r.id, vote: 'yes' })"
                >
                  Sì, rimuovi
                </button>
                <button
                  class="btn small"
                  :class="{ ghost: r.myVote !== 'no' }"
                  :disabled="vote.isPending.value"
                  @click="vote.mutate({ slug, id: r.id, vote: 'no' })"
                >
                  No
                </button>
              </div>
            </div>
          </div>
        </template>

        <h2 class="section-title">Giocatori</h2>
        <ul class="members card">
          <li v-for="p in group.members" :key="p.id">
            <div class="member">
              <PlayerChip :player="p" link :size="34" @click="view(group)" />
              <button
                v-if="(canPropose(p) || group.canAdminRemove) && confirming !== p.id"
                class="btn small ghost"
                @click="confirming = p.id"
              >
                Rimuovi…
              </button>
            </div>
            <div v-if="confirming === p.id" class="confirm">
              <p class="muted">
                Le sue partite restano. Non potrà più giocare qui né rientrare con il link.
                <template v-if="canPropose(p)">Decide la maggioranza dei membri registrati.</template>
              </p>
              <div class="row">
                <button v-if="canPropose(p)" class="btn small danger" :disabled="propose.isPending.value" @click="doPropose(p.id)">
                  Proponi la rimozione
                </button>
                <button
                  v-if="group.canAdminRemove"
                  class="btn small danger"
                  :disabled="adminRemove.isPending.value"
                  @click="doAdminRemove(p.id)"
                >
                  Rimuovi subito (admin)
                </button>
                <button class="btn small ghost" @click="confirming = null">Annulla</button>
              </div>
            </div>
          </li>
        </ul>
      </template>
    </template>
  </main>
</template>

<style scoped>
.hero {
  margin: 10px 0 16px;
}
.hero h1 {
  font-size: 2.1rem;
  overflow-wrap: anywhere;
}
.hero p {
  margin: 4px 0 0;
}
.label {
  display: block;
  font-size: 0.72rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--ink-2);
}
.rename {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
}
.rename input {
  flex: 1;
  min-width: 0;
  padding: 10px 12px;
  border: 1.5px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--card);
  font: inherit;
  font-size: 1.2rem;
  font-weight: 700;
}
.note {
  display: grid;
  gap: 12px;
  justify-items: start;
  padding: 16px;
}
.note p {
  margin: 0;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 18px;
}
.invite {
  display: grid;
  gap: 10px;
  justify-items: start;
  padding: 16px;
  margin-bottom: 18px;
}
.invite .section-title,
.invite p {
  margin: 0;
}
.link {
  max-width: 100%;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--paper);
  font-size: 0.85rem;
  overflow-wrap: anywhere;
}
.votes {
  display: grid;
  gap: 10px;
  margin-bottom: 18px;
}
.vote {
  padding: 14px 16px;
}
.vote p {
  margin: 0 0 10px;
}
.vote .muted {
  display: block;
  margin-top: 4px;
  font-size: 0.85rem;
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.members {
  list-style: none;
  margin: 0;
  padding: 4px;
}
.members li {
  padding: 8px 10px;
}
.members li + li {
  border-top: 1px solid var(--line);
}
.member {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 44px;
}
.confirm p {
  margin: 8px 0;
  font-size: 0.88rem;
}
</style>
