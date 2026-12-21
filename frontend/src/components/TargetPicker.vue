<!-- What the first set is played to: 31, 41 or 51. -->
<script setup lang="ts">
import { SET_TARGETS, type SetTarget } from "@maraffometro/shared";

defineProps<{ modelValue: SetTarget; disabled?: boolean }>();
defineEmits<{ "update:modelValue": [target: SetTarget] }>();
</script>

<template>
  <div class="targets" role="radiogroup" aria-label="Punti del primo set">
    <button
      v-for="t in SET_TARGETS"
      :key="t"
      role="radio"
      :aria-checked="modelValue === t"
      class="target num"
      :class="{ on: modelValue === t }"
      :disabled="disabled"
      @click="$emit('update:modelValue', t)"
    >
      {{ t }}
    </button>
  </div>
</template>

<style scoped>
.targets {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.target {
  min-height: 64px;
  border-radius: var(--radius);
  border: 2px solid var(--line);
  background: var(--card);
  color: var(--ink);
  font-size: 1.8rem;
  font-weight: 800;
  cursor: pointer;
}
.target:disabled {
  cursor: default;
}
.target.on {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--paper);
}
</style>
