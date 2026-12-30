<!-- A tomato, a brick or a bucket of water: whole, or as it lands. -->
<script setup lang="ts">
import type { Throwable } from "@maraffometro/shared";

defineProps<{ what: Throwable; landed?: boolean }>();
</script>

<template>
  <svg viewBox="0 0 100 100" aria-hidden="true" stroke="#2a1f17" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
    <template v-if="what === 'pomodoro'">
      <g v-if="landed">
        <path
          fill="#d5402b"
          d="M50 12c7 0 6 14 13 16s14-10 20-4-6 13-4 20 17 2 17 9-14 5-17 12 9 13 3 19-12-6-19-3 1 16-7 16-3-14-10-16-13 9-18 4 5-13 2-19-18 0-18-8 13-5 16-12-9-13-4-19 13 5 19 1 0-16 7-16z"
        />
        <path fill="#ee7a5c" stroke="none" d="M42 36c9-6 22-1 23 9s-9 17-19 15-13-18-4-24z" />
        <g fill="#f6e5bd" stroke="none">
          <ellipse cx="45" cy="45" rx="2.5" ry="4" /><ellipse cx="56" cy="42" rx="2.5" ry="4" /><ellipse cx="53" cy="54" rx="2.5" ry="4" />
          <ellipse cx="70" cy="62" rx="2" ry="3.5" /><ellipse cx="33" cy="65" rx="2" ry="3.5" />
        </g>
      </g>
      <g v-else>
        <path fill="#d5402b" d="M50 28c22-9 39 6 38 27S69 90 50 90 13 76 12 55 28 19 50 28z" />
        <path fill="none" stroke="#f3a088" stroke-width="5" d="M24 50c1-7 5-11 10-12" />
        <path fill="#4f8a3c" d="M50 30 34 22l13-1-2-12h9l-1 12 14 1z" />
      </g>
    </template>
    <template v-else-if="what === 'mattone'">
      <path v-if="landed" fill="#ffd56b" d="m50 2 10 22 22-12-6 24 22 6-20 14 14 22-25-5-5 24-15-18-19 15-1-24-25 0 17-19L3 36l25-3-5-23 21 13z" />
      <g :transform="landed ? 'rotate(-14 50 50)' : ''">
        <path fill="#b4552f" d="M14 42 74 34l14 10v26l-60 10-14-12z" />
        <path fill="#d07a4e" d="M14 42 74 34l14 10-60 9z" />
        <path fill="none" d="M28 53v27" />
        <g fill="#7d3519" stroke="none"><ellipse cx="38" cy="45" rx="6" ry="2.5" /><ellipse cx="54" cy="43" rx="6" ry="2.5" /><ellipse cx="69" cy="41" rx="5" ry="2.3" /></g>
      </g>
    </template>
    <template v-else>
      <g v-if="landed" fill="#6fb7e0">
        <path d="M8 74c-4-10 9-14 14-24S26 20 34 18s7 14 13 16 10-20 17-17 1 18 7 24 20 0 21 12-6 14-2 22-14 13-40 13S11 84 8 74z" />
        <path d="M14 28c5 6 5 12 0 12s-5-6 0-12zM88 22c5 6 5 12 0 12s-5-6 0-12zM52 2c5 6 5 12 0 12s-5-6 0-12z" />
        <path fill="none" stroke="#e3f3fb" stroke-width="5" d="M24 72c4-10 9-12 13-22M52 74c0-9 6-10 9-20" />
      </g>
      <g v-else>
        <path fill="none" d="M20 36c0-36 60-36 60 0" />
        <path fill="#a9b3b8" d="m18 38 9 50h46l9-50z" />
        <ellipse cx="50" cy="38" rx="32" ry="9" fill="#6fb7e0" />
        <path fill="none" stroke="#7d888e" d="m23 62 54 0" />
      </g>
    </template>
  </svg>
</template>
