<script setup lang="ts">
import { computed, ref } from "vue";
import { enablePush, pushState } from "@/composables/push";
import { readStored, writeStored } from "@/composables/storage";

/** Asks once, on the home page, whether this phone should hear when someone is missing at the table. */
const DISMISS_KEY = "maraffometro.push-prompt-dismissed";
const dismissed = ref(readStored(DISMISS_KEY) === "1");
const visible = computed(() => pushState.value === "off" && !dismissed.value);

function dismiss() {
  dismissed.value = true;
  writeStored(DISMISS_KEY, "1");
}

async function turnOn() {
  await enablePush().catch(() => {});
  if (pushState.value !== "off") dismiss();
}
</script>

<template>
  <section v-if="visible" class="prompt card">
    <p><strong>Manca uno al tavolo?</strong> Ricevi una notifica quando la tua compagnia cerca giocatori.</p>
    <div class="row">
      <button class="btn small" @click="turnOn">Attiva le notifiche</button>
      <button class="btn small ghost" @click="dismiss">No, grazie</button>
    </div>
  </section>
</template>

<style scoped>
.prompt {
  padding: 14px 16px;
  margin-bottom: 16px;
}
.prompt p {
  margin: 0 0 10px;
}
.row {
  display: flex;
  gap: 8px;
}
</style>
