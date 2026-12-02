<script setup lang="ts">
import { computed, ref } from "vue";
import type { MyGroupDTO } from "@maraffometro/shared";
import { useGroupCalls } from "@/api/queries";
import { disablePush, enablePush, pushState } from "@/composables/push";
import { isBrave } from "@/composables/pwa";
import ToggleSwitch from "./ToggleSwitch.vue";

/** The profile's notification settings: this phone, then each compagnia. */
const props = defineProps<{ groups: MyGroupDTO[] }>();

const calls = useGroupCalls();
const busy = ref(false);
/** Why turning them on failed, said so the player can act on it; null when it didn't. */
const failed = ref<string | null>(null);
const deviceOn = computed(() => pushState.value === "on");
const canSwitch = computed(() => pushState.value === "on" || pushState.value === "off");

async function toggleDevice() {
  busy.value = true;
  failed.value = null;
  try {
    await (deviceOn.value ? disablePush() : enablePush());
  } catch {
    failed.value = (await isBrave())
      ? "Brave blocca le notifiche: in Impostazioni → Privacy e sicurezza attiva «Usa i servizi Google per i messaggi push», riavvia Brave e riprova. Su Android, consenti le notifiche al sito e a Brave."
      : "Non sono riuscito ad attivarle, riprova.";
  } finally {
    busy.value = false;
  }
}

const NOTES: Partial<Record<typeof pushState.value, string>> = {
  install: "Su iPhone le notifiche arrivano solo all'app installata: Condividi → Aggiungi alla schermata Home, poi aprila da lì.",
  unsupported: "Questo browser non riceve notifiche.",
  denied: "Hai bloccato le notifiche per questo sito: riattivale dalle impostazioni del browser.",
  unavailable: "Le notifiche non sono ancora attive su Maraffometro.",
};
</script>

<template>
  <section class="push card">
    <ToggleSwitch :on="deviceOn" :disabled="!canSwitch || busy" @toggle="toggleDevice">
      <strong>Notifiche su questo telefono</strong>
      <small class="muted">Quando qualcuno cerca chi manca al tavolo.</small>
    </ToggleSwitch>
    <p v-if="NOTES[pushState]" class="note muted">{{ NOTES[pushState] }}</p>
    <p v-if="failed" class="note error">{{ failed }}</p>
    <template v-if="props.groups.length">
      <ToggleSwitch
        v-for="g in props.groups"
        :key="g.id"
        :on="g.lfgPush"
        :disabled="calls.isPending.value"
        @toggle="calls.mutate({ slug: g.slug, on: !g.lfgPush })"
      >
        <span>Chiamate da <strong>{{ g.name }}</strong></span>
      </ToggleSwitch>
    </template>
  </section>
</template>

<style scoped>
.push {
  padding: 2px 0;
}
.push > * + * {
  border-top: 1px solid var(--line);
}
.note {
  margin: 0;
  padding: 10px 14px;
  font-size: 0.85rem;
}
</style>
