<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type { MyGroupDTO } from "@maraffometro/shared";
import { useGroupCalls } from "@/api/queries";
import { disablePush, enablePush, pushState } from "@/composables/push";
import { NOT_ARRIVING, browserKind, failureHelp, stateHelp, type BrowserKind } from "@/composables/pushHelp";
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

const kind = ref<BrowserKind>("other");
onMounted(async () => {
  kind.value = browserKind(navigator.userAgent, await isBrave());
});
const help = computed(() => failed.value ?? stateHelp(pushState.value, kind.value));

async function toggleDevice() {
  busy.value = true;
  failed.value = null;
  try {
    await (deviceOn.value ? disablePush() : enablePush());
  } catch {
    failed.value = failureHelp(kind.value);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="push card">
    <ToggleSwitch :on="deviceOn" :disabled="!canSwitch || busy" @toggle="toggleDevice">
      <strong>Notifiche su questo telefono</strong>
      <small class="muted">Quando qualcuno cerca chi manca al tavolo.</small>
    </ToggleSwitch>
    <p v-if="help" class="note" :class="failed ? 'error' : 'muted'">{{ help }}</p>
    <p v-else-if="deviceOn" class="note muted">{{ NOT_ARRIVING }}</p>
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
