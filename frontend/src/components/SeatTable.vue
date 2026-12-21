<!-- The four seats round the felt, partners facing each other. The slot goes under a seat. -->
<script setup lang="ts">
import { teamOfSeat, type PlayerDTO, type Seat } from "@maraffometro/shared";
import PlayerAvatar from "./PlayerAvatar.vue";

const props = withDefaults(
  defineProps<{
    players: readonly (PlayerDTO | null)[];
    /** The seat shown at the bottom. */
    bottom?: Seat;
    emptyLabel?: string;
    selected?: Seat | null;
    canPick?: (seat: Seat) => boolean;
    canRemove?: (seat: Seat) => boolean;
  }>(),
  { bottom: 0, emptyLabel: "Siedi", selected: null, canPick: () => true, canRemove: () => true },
);
defineEmits<{ pick: [seat: Seat]; remove: [seat: Seat] }>();

/** Bottom, right, top, left: the lead goes round the table counter-clockwise, as in the game. */
const positions = ["bottom", "right", "top", "left"] as const;
const seatAt = (i: number) => ((props.bottom + i) % 4) as Seat;
</script>

<template>
  <div class="table" role="group" aria-label="Il tavolo">
    <div class="felt">
      <div class="pairs">
        <span class="team-a">Coppia A</span>
        <span class="team-b">Coppia B</span>
      </div>
    </div>
    <div v-for="(pos, i) in positions" :key="pos" class="seat" :class="[pos, `t${teamOfSeat(seatAt(i))}`]">
      <button
        class="who"
        :class="{ selected: selected === seatAt(i) }"
        :aria-pressed="selected === null ? undefined : selected === seatAt(i)"
        :disabled="!canPick(seatAt(i))"
        @click="$emit('pick', seatAt(i))"
      >
        <template v-if="players[seatAt(i)]">
          <PlayerAvatar :player="players[seatAt(i)]!" :size="52" />
          <span class="name">{{ players[seatAt(i)]!.name }}</span>
        </template>
        <template v-else>
          <span class="empty" aria-hidden="true">+</span>
          <span class="name muted">{{ emptyLabel }}</span>
        </template>
      </button>
      <slot :seat="seatAt(i)" />
      <button
        v-if="players[seatAt(i)] && canRemove(seatAt(i))"
        class="x"
        :aria-label="`Togli ${players[seatAt(i)]!.name}`"
        @click="$emit('remove', seatAt(i))"
      >
        ✕
      </button>
    </div>
  </div>
</template>

<style scoped>
.table {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1.25fr 1fr;
  grid-template-rows: auto 150px auto;
  grid-template-areas:
    ". top ."
    "left felt right"
    ". bottom .";
  gap: 6px;
  align-items: center;
  justify-items: center;
}
.felt {
  grid-area: felt;
  width: 100%;
  height: 100%;
  border-radius: 22px;
  background: radial-gradient(circle at 50% 40%, color-mix(in srgb, var(--felt) 80%, #fff 8%), var(--felt));
  box-shadow: inset 0 0 0 6px color-mix(in srgb, var(--felt) 70%, #000 30%);
  display: grid;
  place-items: center;
}
.pairs {
  display: grid;
  gap: 4px;
  text-align: center;
  font-size: 0.75rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}
.pairs .team-a {
  color: #f6c4b4;
}
.pairs .team-b {
  color: #b8e3cc;
}
.seat {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 4px;
}
.top {
  grid-area: top;
}
.bottom {
  grid-area: bottom;
}
.left {
  grid-area: left;
}
.right {
  grid-area: right;
}
.who {
  display: grid;
  justify-items: center;
  gap: 4px;
  min-width: 84px;
  padding: 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  cursor: pointer;
}
.who:disabled {
  cursor: default;
}
.who.selected {
  background: var(--gold-soft);
  box-shadow: inset 0 0 0 2px var(--gold);
}
.name {
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 700;
  font-size: 0.9rem;
}
.t0 .name {
  color: var(--team-a);
}
.t1 .name {
  color: var(--team-b);
}
.empty {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  border: 2px dashed var(--ink-2);
  font-size: 1.5rem;
  color: var(--ink-2);
}
.t0 .empty {
  border-color: var(--team-a);
  color: var(--team-a);
}
.t1 .empty {
  border-color: var(--team-b);
  color: var(--team-b);
}
.x {
  position: absolute;
  top: 0;
  right: 4px;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 1px solid var(--line);
  background: var(--card);
  font-size: 0.7rem;
  cursor: pointer;
}
</style>
