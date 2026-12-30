/** The table's sounds, made on the spot: nothing to download, nobody's rights. */
import { onScopeDispose, ref, watch } from "vue";
import type { TableView, Throwable } from "@maraffometro/shared";
import { readStored, writeStored } from "@/composables/storage";
import type { TableConnection } from "./connection";

const KEY = "online-muted";
export const muted = ref(readStored(KEY) !== null);
export function toggleMuted() {
  muted.value = !muted.value;
  writeStored(KEY, muted.value ? "1" : null);
}

let ctx: AudioContext | undefined;
/** Browsers only let a page be heard after a tap; iPhones silence it again after a call. */
function unlock() {
  if (typeof AudioContext === "undefined") return;
  ctx ??= new AudioContext();
  if (ctx.state !== "running") void ctx.resume();
}

interface Burst {
  /** Seconds from now. */
  at?: number;
  /** Hz, sliding to `to`. */
  freq: number;
  to?: number;
  long: number;
  loud: number;
}

function shape(node: AudioNode, pitch: AudioParam, { at = 0, freq, to = freq, long, loud }: Burst): number {
  const start = ctx!.currentTime + at;
  const gain = ctx!.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(loud, start + Math.min(0.02, long / 4));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + long);
  pitch.setValueAtTime(freq, start);
  pitch.exponentialRampToValueAtTime(to, start + long);
  node.connect(gain).connect(ctx!.destination);
  return start;
}
function tone(b: Burst, type: OscillatorType = "sine") {
  const osc = ctx!.createOscillator();
  osc.type = type;
  const start = shape(osc, osc.frequency, b);
  osc.start(start);
  osc.stop(start + b.long);
}
/** Paper, air and water: noise through a filter. */
function rustle(b: Burst) {
  const buffer = ctx!.createBuffer(1, Math.ceil(ctx!.sampleRate * b.long), ctx!.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const source = ctx!.createBufferSource();
  source.buffer = buffer;
  const filter = ctx!.createBiquadFilter();
  filter.type = "bandpass";
  source.connect(filter);
  source.start(shape(filter, filter.frequency, b));
}

const thud = (at: number) => {
  tone({ at, freq: 150, to: 55, long: 0.16, loud: 0.7 });
  rustle({ at, freq: 700, long: 0.05, loud: 0.4 });
};
const notes = (freqs: number[], step: number, long: number) =>
  freqs.forEach((freq, i) => tone({ at: i * step, freq, long, loud: 0.18 }, "triangle"));

const SOUNDS = {
  card: () => rustle({ freq: 1800, to: 700, long: 0.09, loud: 0.5 }),
  deal: () => rustle({ freq: 2600, to: 1400, long: 0.12, loud: 0.3 }),
  cut: () => [0, 0.06, 0.12, 0.18].forEach((at) => rustle({ at, freq: 2200, long: 0.05, loud: 0.3 })),
  gather: () => rustle({ freq: 900, to: 2400, long: 0.25, loud: 0.25 }),
  knock: () => [0, 0.17].forEach(thud),
  slide: () => rustle({ freq: 1200, to: 3000, long: 0.6, loud: 0.3 }),
  fly: () => rustle({ freq: 500, to: 2600, long: 0.5, loud: 0.35 }),
  maraffa: () => notes([523, 659, 784, 1047], 0.09, 0.35),
  turn: () => notes([660, 880], 0.1, 0.22),
  count: () => notes([392, 494, 587], 0.07, 0.4),
  set: () => notes([523, 523, 784, 1047], 0.13, 0.4),
  say: () => tone({ freq: 420, to: 760, long: 0.1, loud: 0.25 }),
  throw: () => rustle({ freq: 400, to: 1500, long: 0.55, loud: 0.3 }),
  pomodoro: () => {
    rustle({ freq: 500, to: 160, long: 0.28, loud: 0.9 });
    tone({ freq: 190, to: 60, long: 0.2, loud: 0.4 });
  },
  mattone: () => {
    thud(0);
    tone({ freq: 900, to: 300, long: 0.12, loud: 0.2 }, "square");
    thud(0.22);
  },
  secchio: () => {
    rustle({ freq: 900, to: 300, long: 0.8, loud: 0.8 });
    [0.3, 0.45, 0.55].forEach((at) => tone({ at, freq: 700, to: 1300, long: 0.07, loud: 0.12 }));
  },
} satisfies Record<Throwable, () => void> & Record<string, () => void>;
export type Sound = keyof typeof SOUNDS;

export function play(sound: Sound) {
  if (!muted.value && ctx?.state === "running") SOUNDS[sound]();
}

/** What is heard between one view of the table and the next. */
export function soundsBetween(before: TableView, now: TableView): Sound[] {
  const heard: Sound[] = [];
  if (before.phase === "cut" && now.phase === "deal") heard.push(now.dealing ? "cut" : "knock");
  if (now.thrown > before.thrown) heard.push("deal");
  if (now.trick.length > before.trick.length) {
    const { calls } = now.trick.at(-1)!;
    if (calls.includes("maraffa")) heard.push("maraffa");
    if (calls.includes("busso")) heard.push("knock");
    if (calls.includes("volo")) heard.push("fly");
    else if (calls.includes("striscio")) heard.push("slide");
    else heard.push("card");
  }
  if (before.trick.length === 4 && now.trick.length === 0) heard.push("gather");
  if (now.phase !== before.phase && now.phase === "count") heard.push("count");
  if (now.phase !== before.phase && now.phase === "set_over") heard.push("set");
  const mine = (v: TableView) => v.phase !== "set_over" && !v.paused && v.waitingFor.includes(v.mySeat!);
  if (mine(now) && !mine(before)) heard.push("turn");
  return heard;
}

/** Plays along with the table for as long as it's on screen. */
export function useTableSounds(state: TableConnection["state"]) {
  document.addEventListener("pointerup", unlock);
  document.addEventListener("keyup", unlock);
  onScopeDispose(() => {
    document.removeEventListener("pointerup", unlock);
    document.removeEventListener("keyup", unlock);
  });
  watch(
    () => state.view,
    (now, before) => {
      if (now && before) soundsBetween(before, now).forEach(play);
    },
  );
  watch(
    () => state.wake?.n,
    () => play("knock"),
  );
}
