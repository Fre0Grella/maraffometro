<script setup lang="ts">
/** An on/off switch with its label; the whole row is the target. */
defineProps<{ on: boolean; disabled?: boolean }>();
defineEmits<{ toggle: [] }>();
</script>

<template>
  <button type="button" role="switch" class="toggle" :aria-checked="on" :disabled="disabled" @click="$emit('toggle')">
    <span class="label"><slot /></span>
    <span class="track" aria-hidden="true"><span class="thumb" /></span>
  </button>
</template>

<style scoped>
.toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 12px 14px;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.toggle:disabled {
  opacity: 0.5;
  cursor: default;
}
.label {
  display: grid;
  gap: 2px;
}
.track {
  flex: none;
  width: 44px;
  height: 26px;
  padding: 3px;
  border-radius: 999px;
  background: var(--line);
  transition: background 0.15s;
}
.thumb {
  display: block;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--card);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  transition: transform 0.15s;
}
[aria-checked="true"] .track {
  background: var(--ok);
}
[aria-checked="true"] .thumb {
  transform: translateX(18px);
}
@media (prefers-reduced-motion: reduce) {
  .track,
  .thumb {
    transition: none;
  }
}
</style>
