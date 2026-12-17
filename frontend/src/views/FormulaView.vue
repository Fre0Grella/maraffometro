<!--
  The ranking formula, formally, for whoever wants the numbers. Reached from
  the "Come funziona la classifica" sheet and from the Vecchio's answer; every
  value comes from shared/src/ranking.ts, so this page can't drift from the
  Worker. docs/ranking.md has the why behind each choice.
-->
<script setup lang="ts">
import {
  DISPLAY_BASE,
  DISPLAY_SCALE,
  HALF_LIFE_DAYS,
  MATCH_WEIGHT,
  PRIOR_SD,
  PROVISIONAL_SETS,
  TARGET_WEIGHT,
  marginWeight,
} from "@maraffometro/shared";

const scale = DISPLAY_SCALE.toFixed(1);
const tauPoints = Math.round(PRIOR_SD * DISPLAY_SCALE);
const margins: [number, number][] = [
  [42, 40],
  [41, 30],
  [41, 20],
  [41, 10],
  [44, 0],
];
</script>

<template>
  <main class="page formula">
    <RouterLink to="/" class="back muted">← Classifica</RouterLink>
    <h1>La formula</h1>
    <p class="muted">Per chi vuole i conti. La versione a parole è nel “Come funziona la classifica”.</p>

    <h2>Il modello</h2>
    <p>
      Bradley–Terry bayesiano a coppie. Ogni giocatore <var>i</var> ha una forza <var>θ<sub>i</sub></var>; la forza
      di una coppia è la somma dei due. La probabilità che la coppia A vinca un set contro la coppia B è
    </p>
    <p class="eq">P(A) = σ(θ<sub>A1</sub> + θ<sub>A2</sub> − θ<sub>B1</sub> − θ<sub>B2</sub>), σ(x) = 1 / (1 + e<sup>−x</sup>)</p>

    <h2>La stima</h2>
    <p>
      Le forze sono la stima MAP sotto un prior gaussiano <var>θ ~ N(0, τ²)</var> con <var>τ = {{ PRIOR_SD }}</var>
      (≈ {{ tauPoints }} punti), trovata con il metodo di Newton. Il problema è strettamente concavo: la soluzione è
      unica e non dipende dall'ordine delle partite. Si rifà da capo, su tutta la storia della compagnia, ogni volta
      che una partita viene registrata o annullata; ogni compagnia ha la sua classifica.
    </p>
    <p>
      Il “±” è la deviazione standard a posteriori (approssimazione di Laplace: la radice della diagonale di
      (−H)<sup>−1</sup>, con <var>H</var> l'hessiana della log-posterior nel massimo), riportata in punti.
    </p>

    <h2>Le osservazioni e i pesi</h2>
    <p>
      Ogni set finito è un'osservazione <var>y</var> ∈ {0, 1} con peso
      <var>w = w<sub>età</sub> · w<sub>lunghezza</sub> · w<sub>margine</sub></var>. Una partita decisa con almeno 2
      set finiti aggiunge un'osservazione di peso {{ MATCH_WEIGHT }}. I set non finiti non contano per la classifica.
    </p>
    <table>
      <thead>
        <tr><th>Set a</th><th v-for="(w, t) in TARGET_WEIGHT" :key="t" class="num">{{ t }}</th></tr>
      </thead>
      <tbody>
        <tr><td><var>w<sub>lunghezza</sub></var></td><td v-for="(w, t) in TARGET_WEIGHT" :key="t" class="num">{{ w }}</td></tr>
      </tbody>
    </table>
    <p class="eq">w<sub>margine</sub> = 1 + 0.5 · ln(1 + 4m), m = min(1, |punti A − punti B| / traguardo)</p>
    <table>
      <thead>
        <tr><th>Set a 41</th><th v-for="s in margins" :key="s.join()" class="num">{{ s[0] }}–{{ s[1] }}</th></tr>
      </thead>
      <tbody>
        <tr>
          <td><var>w<sub>margine</sub></var></td>
          <td v-for="s in margins" :key="s.join()" class="num">{{ marginWeight(s, 41).toFixed(2) }}</td>
        </tr>
      </tbody>
    </table>
    <p class="eq">w<sub>età</sub> = 0.5<sup>Δt / {{ HALF_LIFE_DAYS }}</sup></p>
    <p>
      con <var>Δt</var> i giorni dalla partita più recente della compagnia, non da oggi: i punteggi cambiano solo quando
      si registra o si annulla una partita, mai durante la notte.
    </p>

    <h2>Il punteggio</h2>
    <p class="eq">R = {{ DISPLAY_BASE }} + θ · 400 / ln 10 = {{ DISPLAY_BASE }} + {{ scale }} · θ</p>
    <p>
      È la scala Elo: 200 punti di differenza tra due coppie vogliono dire circa il 76% di probabilità di vincere un
      set. Sotto i {{ PROVISIONAL_SETS }} set finiti la posizione è provvisoria.
    </p>

    <h2>La variazione di una partita</h2>
    <p>
      La variazione mostrata è <var>R<sub>dopo</sub> − R<sub>prima</sub></var>, con il riadattamento completo. Al primo
      ordine (un passo di Newton, ignorando le correlazioni tra giocatori) la parte dovuta alla partita è
    </p>
    <p class="eq">ΔR ≈ ± σ<sub>R</sub>² / {{ scale }} · Σ w · (y − p)</p>
    <p>
      con <var>p</var> la probabilità attesa prima della partita e <var>σ<sub>R</sub></var> il “±” del giocatore. È
      piccola quando il “±” è piccolo (tanti set alle spalle) o quando le sorprese <var>y − p</var> si compensano, come
      in un 2–1. Il resto viene dal riadattamento di tutti: correlazioni tra chi ha giocato insieme o contro, ristima
      degli altri e perdita di peso dei risultati vecchi.
    </p>
  </main>
</template>

<style scoped>
.back {
  text-decoration: none;
  font-weight: 600;
}
h1 {
  font-size: 2rem;
  margin: 8px 0 4px;
}
h2 {
  font-size: 1.2rem;
  margin: 26px 0 8px;
}
.eq {
  overflow-x: auto;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: var(--paper-2);
  font-family: ui-monospace, monospace;
  font-size: 0.9rem;
  white-space: nowrap;
}
var {
  font-style: italic;
}
table {
  width: 100%;
  border-collapse: collapse;
  margin: 8px 0;
  font-size: 0.9rem;
}
th,
td {
  padding: 6px 4px;
  border-bottom: 1px solid var(--line);
  text-align: left;
}
</style>
