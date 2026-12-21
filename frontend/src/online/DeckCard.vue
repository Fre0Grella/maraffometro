<!-- A Piacentine card, face up, or its back when `card` is null. Fills its container's width. -->
<script setup lang="ts">
import type { Card } from "@maraffometro/shared";

defineProps<{ card: Card | null }>();
</script>

<template>
  <span class="deck-card">{{ card ?? "" }}</span>
</template>

<style scoped>
.deck-card {
  display: block;
  width: 100%;
  aspect-ratio: 5 / 9;
}
</style>
