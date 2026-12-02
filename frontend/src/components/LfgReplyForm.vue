<script setup lang="ts">
import { ref, watch } from "vue";
import { LFG_COMMENT_MAX, LFG_ETA_MINUTES, type LfgAnswer, type LfgReplyDTO } from "@maraffometro/shared";
import { useReply } from "@/api/queries";

/** Answering a search: coming, coming later, not coming, and a comment with any of them, or alone. */
const props = defineProps<{ searchId: string; current: LfgReplyDTO | null }>();

const send = useReply();
const answer = ref<LfgAnswer | null>(null);
const eta = ref<number>(LFG_ETA_MINUTES[1]);
const comment = ref("");
const saved = ref(false);

// Start from what the player already answered.
watch(
  () => props.current,
  (c) => {
    if (!c) return;
    answer.value = c.answer;
    if (c.etaMinutes) eta.value = c.etaMinutes;
    comment.value = c.comment ?? "";
  },
  { immediate: true },
);

function choose(a: LfgAnswer) {
  answer.value = answer.value === a ? null : a;
  saved.value = false;
}

async function submit() {
  await send.mutateAsync({
    id: props.searchId,
    reply: {
      answer: answer.value,
      etaMinutes: answer.value === "later" ? eta.value : null,
      comment: comment.value.trim() || null,
    },
  });
  saved.value = true;
}
</script>

<template>
  <form class="reply card" @submit.prevent="submit">
    <div class="answers" role="radiogroup" aria-label="Ci sei?">
      <button type="button" role="radio" class="yes" :aria-checked="answer === 'yes'" @click="choose('yes')">Ci sono</button>
      <button type="button" role="radio" class="later" :aria-checked="answer === 'later'" @click="choose('later')">
        Arrivo tra…
      </button>
      <button type="button" role="radio" class="no" :aria-checked="answer === 'no'" @click="choose('no')">Non posso</button>
    </div>
    <div v-if="answer === 'later'" class="eta" role="radiogroup" aria-label="Tra quanto arrivi">
      <button
        v-for="m in LFG_ETA_MINUTES"
        :key="m"
        type="button"
        role="radio"
        class="num"
        :aria-checked="eta === m"
        @click="eta = m"
      >
        {{ m }} min
      </button>
    </div>
    <label class="field">
      Commento <small class="muted">(facoltativo)</small>
      <input
        v-model="comment"
        :maxlength="LFG_COMMENT_MAX"
        placeholder="porto le carte, finisco e scendo…"
        @input="saved = false"
      />
    </label>
    <button class="btn block" :disabled="send.isPending.value || (!answer && !comment.trim())">
      {{ current ? "Aggiorna la risposta" : "Rispondi" }}
    </button>
    <p v-if="saved && !send.isPending.value" class="ok">Risposta inviata.</p>
    <p v-if="send.error.value" class="error">{{ send.error.value.message }}</p>
  </form>
</template>

<style scoped>
.reply {
  display: grid;
  gap: 12px;
  padding: 14px;
  margin-bottom: 8px;
}
.answers,
.eta {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.eta {
  grid-template-columns: repeat(4, 1fr);
}
.answers button,
.eta button {
  padding: 12px 4px;
  border: 1.5px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--card);
  color: var(--ink);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.eta button {
  padding: 8px 0;
}
.yes[aria-checked="true"] {
  border-color: var(--ok);
  background: var(--ok);
  color: #fff;
}
.later[aria-checked="true"],
.eta [aria-checked="true"] {
  border-color: var(--gold);
  background: var(--gold-soft);
}
.no[aria-checked="true"] {
  border-color: var(--danger);
  color: var(--danger);
}
.ok {
  margin: 0;
  color: var(--ok);
  font-weight: 600;
}
</style>
