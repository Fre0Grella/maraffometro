<script setup lang="ts">
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { LFG_DEFAULT_MINUTES, LFG_MINUTES, LFG_PLACE_MAX, TABLE_SEATS, missingText, type PlayerDTO } from "@maraffometro/shared";
import { useStartSearch } from "@/api/queries";
import BottomSheet from "./BottomSheet.vue";
import ToggleSwitch from "./ToggleSwitch.vue";

/** Starting a search from New Match: where, for how long, then the call goes out. */
const props = defineProps<{ open: boolean; groupId: string; groupName: string; present: PlayerDTO[] }>();
const emit = defineEmits<{ close: [] }>();

const router = useRouter();
const start = useStartSearch();
const place = ref("");
/** A guest has no account to play from. */
const hasGuest = computed(() => props.present.some((p) => p.isGuest));
const wantsOnline = ref(false);
const online = computed(() => wantsOnline.value && !hasGuest.value);
const minutes = ref<number>(LFG_DEFAULT_MINUTES);

async function send() {
  const search = await start.mutateAsync({
    groupId: props.groupId,
    present: props.present.map((p) => p.id),
    place: place.value.trim() || undefined,
    online: online.value,
    minutes: minutes.value,
  });
  emit("close");
  router.push(`/lfg/${search.id}`);
}
</script>

<template>
  <BottomSheet :open="open" title="Cerca chi manca" @close="emit('close')">
    <form class="start" @submit.prevent="send">
      <p class="lead">
        <strong>{{ missingText(TABLE_SEATS - present.length) }}</strong>
        <span class="muted"> · {{ groupName }}</span>
      </p>
      <ToggleSwitch :on="online" :disabled="hasGuest" @toggle="wantsOnline = !wantsOnline">
        <strong>Online</strong>
        <small class="muted">
          {{ hasGuest ? "Con un ospite al tavolo non si può: gli serve il suo accesso." : "Ognuno dal suo telefono: in quattro, il tavolo si apre da solo." }}
        </small>
      </ToggleSwitch>
      <label v-if="!online" class="field">
        Dove siete? <small class="muted">(facoltativo)</small>
        <input v-model="place" :maxlength="LFG_PLACE_MAX" placeholder="al bar, in Poli…" />
      </label>
      <fieldset>
        <legend>Cerca per</legend>
        <div class="minutes" role="radiogroup" aria-label="Per quanto cercare">
          <button
            v-for="m in LFG_MINUTES"
            :key="m"
            type="button"
            role="radio"
            class="num"
            :aria-checked="minutes === m"
            @click="minutes = m"
          >
            {{ m }} min
          </button>
        </div>
      </fieldset>
      <p class="muted hint">Arriva una notifica a chi della compagnia le ha attivate e non sta già giocando.</p>
      <button class="btn block" :disabled="start.isPending.value">Manda la chiamata</button>
      <p v-if="start.error.value" class="error">{{ start.error.value.message }}</p>
    </form>
  </BottomSheet>
</template>

<style scoped>
.start {
  display: grid;
  gap: 14px;
}
.lead {
  margin: 0;
  font-size: 1.1rem;
}
fieldset {
  border: 0;
  margin: 0;
  padding: 0;
}
legend {
  font-weight: 600;
  margin-bottom: 6px;
}
.minutes {
  display: flex;
  gap: 8px;
}
.minutes button {
  flex: 1;
  padding: 10px 0;
  border: 1.5px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--card);
  color: var(--ink);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.minutes [aria-checked="true"] {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--paper);
}
.hint {
  margin: 0;
  font-size: 0.85rem;
}
</style>
