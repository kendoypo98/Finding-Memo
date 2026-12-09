<script setup>
// One block of a request: the coverage bar and a card for each stretch.
import { computed } from 'vue';
import Icon from './Icon.vue';
import Combobox from './Combobox.vue';
import { fmtRange, fmtTime, niceName } from '../lib/schedule.js';
import { state, cantMake, chooseFor } from '../store.js';

const props = defineProps({
  part: { type: Object, required: true },
  index: { type: Number, required: true },
  multi: { type: Boolean, default: false },
});
const use24 = computed(() => state.prefs.use24);
const segs = computed(() => props.part.segments);

// total minutes asked for, so the bar can be drawn to scale
const span = computed(() => (segs.value.length ? segs.value[segs.value.length - 1].end - segs.value[0].start : 0));
const barStart = computed(() => segs.value[0]?.start ?? props.part.start);
const pct = (s) => (span.value ? ((s.end - s.start) / span.value) * 100 : 0);
const colour = (name) => [...new Set(segs.value.map((s) => s.name).filter(Boolean))].indexOf(name) % 4;
const hours = computed(() => {
  const out = [];
  for (let m = Math.ceil(barStart.value / 60) * 60; m < barStart.value + span.value; m += 60) out.push({ m, left: ((m - barStart.value) / span.value) * 100 });
  return out;
});
const hourLabel = (m) => fmtTime(m, use24.value).replace(':00', '');
const key = (s, i) => i + '|' + (s.name || 'none') + '|' + s.start;
</script>

<template>
  <div class="fr-part" :class="{ multi }">
    <div v-if="multi" class="fr-part-head">
      <strong>Room {{ part.room }}</strong>
      <span class="muted">{{ part.kind === 'permanent' ? 'Permanent' : 'Duty' }} · {{ fmtRange(part.start, part.end, use24) }}</span>
      <span v-if="part.none" class="fr-pill ok"><Icon name="check" :size="12" /> no class</span>
      <span v-else-if="part.complete" class="fr-pill ok"><Icon name="check" :size="12" /> covered</span>
      <span v-else class="fr-pill bad"><Icon name="alert" :size="12" /> gap</span>
    </div>

    <p v-if="part.none" class="notice" role="status">
      <Icon name="check" :size="16" /> Room {{ part.room }} has no class during these hours, so no reliever is needed.
    </p>

    <template v-else>
      <template v-if="!multi">
        <p v-if="part.complete" class="notice fr-ok" role="status"><Icon name="check" :size="16" /> The whole time is covered.</p>
        <p v-else class="notice err" role="status">
          <Icon name="alert" :size="16" />
          No available S.A for {{ part.gaps.map((g) => fmtRange(g.start, g.end, use24)).join(', ') }}.
        </p>
      </template>

      <!-- coverage bar, drawn to scale -->
      <div class="fr-bar" role="img" :aria-label="'Coverage from ' + fmtTime(barStart, use24)">
        <div v-for="(s, i) in segs" :key="key(s, i)" class="fr-seg" :class="s.name ? 'c' + colour(s.name) : 'none'" :style="{ width: pct(s) + '%', '--i': i }">
          <span>{{ s.name ? niceName(s.name).split(' ')[0] : 'none' }}</span>
        </div>
      </div>
      <div class="fr-ticks" aria-hidden="true">
        <span v-for="h in hours" :key="h.m" :style="{ left: h.left + '%' }">{{ hourLabel(h.m) }}</span>
      </div>

      <!-- one card per stretch -->
      <TransitionGroup tag="ul" name="fr-card" class="fr-list" appear>
        <li v-for="(s, i) in segs" :key="key(s, i)" class="fr-card" :class="s.name ? 'c' + colour(s.name) : 'none'" :style="{ '--i': i }">
          <div class="fr-time">{{ fmtRange(s.start, s.end, use24) }}</div>
          <template v-if="s.name">
            <div class="fr-name">{{ niceName(s.name) }}</div>
            <div class="fr-why">Free, no class, and their partner is also free, so they can leave their room.</div>
            <div class="fr-row">
              <div v-if="s.options.length" class="fr-change">
                <span>Change</span>
                <Combobox :key="s.name" :options="s.options.map((o) => ({ value: o, label: niceName(o) }))" :searchable="s.options.length > 6"
                  placeholder="Someone else…" aria-label="Choose someone else for this time" @select="(o) => chooseFor(index, i, o.value)" />
              </div>
              <button type="button" class="ghost" @click="cantMake(s.name)"><Icon name="x" :size="14" /> Can't make it</button>
            </div>
          </template>
          <div v-else class="fr-name">No available S.A in this time</div>
        </li>
      </TransitionGroup>
    </template>
  </div>
</template>
