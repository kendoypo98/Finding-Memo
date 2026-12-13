<script setup>
// Shown while relievers are being found: a small timetable is scanned and its blocks light up
// (blue = class, yellow = duty, green = free), then the real result takes its place.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { fmtRange, niceName } from '../lib/schedule.js';
import { state, allBlocks } from '../store.js';

const LANES = [
  [['class', 0, 26], ['duty', 26, 44], ['free', 70, 30]],
  [['duty', 0, 38], ['class', 38, 24], ['duty', 62, 38]],
  [['free', 0, 20], ['class', 20, 36], ['free', 56, 44]],
  [['duty', 8, 30], ['free', 38, 26], ['class', 64, 36]],
  [['class', 0, 18], ['free', 18, 50], ['duty', 68, 32]],
];
const STEPS = ['Reading the schedule', 'Checking who is in class', 'Matching partners in each room', 'Building your list'];
const step = ref(0);
let timer = null;
onMounted(() => { timer = setInterval(() => { step.value = Math.min(STEPS.length - 1, step.value + 1); }, 380); });
onBeforeUnmount(() => clearInterval(timer));
const label = computed(() => (state.req.blocks?.length
  ? `${niceName(state.req.who)} · ${state.req.blocks.length === allBlocks().length ? 'all duty' : 'selected blocks'} · ${state.req.blocks.length} blocks`
  : `${niceName(state.req.who)} · room ${state.req.room} · ${fmtRange(state.req.start, state.req.end, state.prefs.use24)}`));
</script>

<template>
  <section class="card fr-finding" role="status" aria-live="polite">
    <h2>Finding relievers</h2>
    <p class="muted">{{ label }}</p>

    <div class="scan" aria-hidden="true">
      <div v-for="(lane, i) in LANES" :key="i" class="scan-lane">
        <span v-for="(b, j) in lane" :key="j" class="scan-block" :class="b[0]" :style="{ '--l': b[1], '--w': b[2] }" />
      </div>
      <span class="scan-line" />
    </div>

    <p class="scan-step" :key="step">{{ STEPS[step] }}&hellip;</p>
  </section>
</template>
