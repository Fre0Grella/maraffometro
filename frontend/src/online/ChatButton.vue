<!-- The table's chat: a button with how many lines are new, and the sheet it opens. -->
<script setup lang="ts">
import { canChat, CHAT_MAX_LENGTH } from "@maraffometro/shared";
import { computed, nextTick, ref, watch } from "vue";
import BottomSheet from "@/components/BottomSheet.vue";
import type { TableConnection } from "./connection";
import { UNKNOWN } from "./layout";
import { play } from "./sounds";

const props = defineProps<{ table: TableConnection }>();
/** When the last line read was written. */
const readAt = defineModel<string>("readAt", { required: true });

const view = computed(() => props.table.state.view!);
const me = computed(() => view.value.seats[view.value.mySeat!]);
const unread = computed(() => view.value.chat.filter((c) => c.by !== me.value && c.at > readAt.value).length);
const nameOf = (id: string) => (props.table.state.players[id] ?? UNKNOWN).name;

const open = ref(false);
const list = ref<HTMLElement>();
const last = computed(() => view.value.chat.at(-1)?.at ?? "");
watch([open, last], async () => {
  if (!open.value) return;
  readAt.value = last.value;
  await nextTick();
  list.value?.scrollTo?.(0, list.value.scrollHeight);
});
watch(unread, (now, before) => {
  if (now > before) play("say");
});

const text = ref("");
function send() {
  if (!text.value.trim()) return;
  props.table.send({ type: "chat", text: text.value });
  text.value = "";
}
</script>

<template>
  <button class="icon-btn" :aria-label="unread ? `Chat, ${unread} nuovi` : 'Chat'" aria-haspopup="dialog" @click="open = true">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H11l-5 4v-4H4z" /></svg>
    <span v-if="unread" class="unread num">{{ unread }}</span>
  </button>
  <BottomSheet :open="open" title="Chat del tavolo" @close="open = false">
    <ol ref="list" class="lines" aria-live="polite">
      <li v-for="c in view.chat" :key="c.at + c.by" :class="{ mine: c.by === me }">
        <small v-if="c.by !== me">{{ nameOf(c.by) }}</small>
        {{ c.text }}
      </li>
      <li v-if="!view.chat.length" class="none muted">Ancora niente. Si cancella insieme al tavolo.</li>
    </ol>
    <form v-if="canChat(view)" class="field" @submit.prevent="send">
      <input v-model="text" aria-label="Messaggio" placeholder="Scrivi al tavolo" :maxlength="CHAT_MAX_LENGTH" autocomplete="off" enterkeyhint="send" />
      <button class="btn" :disabled="!text.trim()">Invia</button>
    </form>
    <p v-else class="muted">Con le carte in mano non si scrive: la chat riapre alla conta.</p>
  </BottomSheet>
</template>

<style scoped>
.unread {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 20px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--team-a);
  color: #fff;
  font-size: 0.75rem;
  font-weight: 800;
  line-height: 20px;
}
.lines {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 45dvh;
  margin: 0 0 12px;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}
li {
  align-self: flex-start;
  max-width: 82%;
  padding: 6px 12px;
  border-radius: 14px;
  background: var(--card);
  overflow-wrap: anywhere;
}
li.mine {
  align-self: flex-end;
  background: var(--gold-soft);
}
li.none {
  background: none;
}
small {
  display: block;
  color: var(--ink-2);
  font-weight: 700;
}
.field {
  grid-template-columns: 1fr auto;
}
input {
  min-width: 0;
}
p {
  margin: 0;
  text-align: center;
}
</style>
