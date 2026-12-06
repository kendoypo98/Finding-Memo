<script setup>
// Step 2: who covers which stretch, and the message to send.
import { ref, computed, watch } from 'vue';
import Icon from './Icon.vue';
import { DAY_NAMES, fmtRange, fmtTime, niceName } from '../lib/schedule.js';
import { buildMessage, formatDate } from '../lib/message.js';
import { state, tryAnother, cantMake, chooseFor, resetFlow } from '../store.js';
import { burst } from '../lib/confetti.js';
import { sfx } from '../lib/sfx.js';

const req = computed(() => state.req);
const res = computed(() => state.result);
const use24 = computed(() => state.prefs.use24);
const segs = computed(() => res.value?.segments || []);

// total minutes asked for, so the bar can be drawn to scale
const span = computed(() => (segs.value.length ? segs.value[segs.value.length - 1].end - segs.value[0].start : 0));
const barStart = computed(() => segs.value[0]?.start ?? req.value.start);
const pct = (s) => (span.value ? ((s.end - s.start) / span.value) * 100 : 0);
const colour = (name) => {
  const names = [...new Set(segs.value.map((s) => s.name).filter(Boolean))];
  return names.indexOf(name) % 4;
};
const hours = computed(() => {
  const out = [];
  for (let m = Math.ceil(barStart.value / 60) * 60; m < barStart.value + span.value; m += 60) out.push({ m, left: ((m - barStart.value) / span.value) * 100 });
  return out;
});
const hourLabel = (m) => fmtTime(m, use24.value).replace(':00', '');

const message = computed(() => (res.value && segs.value.length
  ? buildMessage({ me: req.value.who, room: req.value.room.trim(), day: res.value.day, date: req.value.date, segments: segs.value, tpl: state.prefs.tpl, use24: use24.value })
  : ''));
const text = ref(message.value);
watch(message, (v) => { text.value = v; });

const copied = ref(false);
const copyFailed = ref(false);
const done = ref(false);
const area = ref(null);
async function copy() {
  let ok = false;
  try {
    await navigator.clipboard.writeText(text.value);
    ok = true;
  } catch {
    area.value?.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
  }
  copied.value = ok;
  if (ok) { done.value = true; burst(); sfx.success(); } else sfx.error();
  copyFailed.value = !ok;
  setTimeout(() => { copied.value = false; copyFailed.value = false; }, 3000);
}

const anyAssigned = computed(() => segs.value.some((s) => s.name));
</script>

<template>
  <section class="card fr-result">
    <div class="card-head">
      <span class="badge-icon"><Icon name="swap" /></span>
      <div>
        <h2>Relievers for {{ niceName(req.who) }}</h2>
        <p class="muted">
          Room {{ req.room }} · {{ DAY_NAMES[res.day] }}, {{ formatDate(req.date) }} · {{ fmtRange(req.start, req.end, use24) }}
          <template v-if="req.onlyClass"> · only while the room has a class</template>
        </p>
      </div>
    </div>

    <p v-if="res.none" class="notice" role="status">
      <Icon name="check" :size="16" /> Room {{ req.room }} has no class during these hours, so no reliever is needed.
    </p>

    <template v-else>
      <p v-if="res.complete" class="notice fr-ok" role="status"><Icon name="check" :size="16" /> The whole time is covered.</p>
      <p v-else class="notice err" role="status">
        <Icon name="alert" :size="16" />
        No available S.A for {{ res.gaps.map((g) => fmtRange(g.start, g.end, use24)).join(', ') }}.
      </p>

      <!-- coverage bar, drawn to scale -->
      <div class="fr-bar" role="img" :aria-label="'Coverage from ' + fmtTime(barStart, use24)">
        <div v-for="(s, i) in segs" :key="i + '|' + (s.name || 'none') + '|' + s.start" class="fr-seg" :class="s.name ? 'c' + colour(s.name) : 'none'" :style="{ width: pct(s) + '%', '--i': i }">
          <span>{{ s.name ? niceName(s.name).split(' ')[0] : 'none' }}</span>
        </div>
      </div>
      <div class="fr-ticks" aria-hidden="true">
        <span v-for="h in hours" :key="h.m" :style="{ left: h.left + '%' }">{{ hourLabel(h.m) }}</span>
      </div>

      <!-- one card per stretch -->
      <TransitionGroup tag="ul" name="fr-card" class="fr-list" appear>
        <li v-for="(s, i) in segs" :key="i + '|' + (s.name || 'none') + '|' + s.start" class="fr-card" :class="s.name ? 'c' + colour(s.name) : 'none'" :style="{ '--i': i }">
          <div class="fr-time">{{ fmtRange(s.start, s.end, use24) }}</div>
          <template v-if="s.name">
            <div class="fr-name">{{ niceName(s.name) }}</div>
            <div class="fr-why">Free, no class, and their partner is also free, so they can leave their room.</div>
            <div class="fr-row">
              <label v-if="s.options.length" class="fr-change">
                <span>Change</span>
                <select :key="s.name" :value="''" aria-label="Choose someone else for this time" @change="chooseFor(i, $event.target.value)">
                  <option value="" disabled selected>Someone else…</option>
                  <option v-for="o in s.options" :key="o" :value="o">{{ niceName(o) }}</option>
                </select>
              </label>
              <button type="button" class="ghost" @click="cantMake(s.name)"><Icon name="x" :size="14" /> Can't make it</button>
            </div>
          </template>
          <div v-else class="fr-name">No available S.A in this time</div>
        </li>
      </TransitionGroup>

      <div v-if="anyAssigned" class="fr-row fr-again">
        <button type="button" @click="tryAnother"><Icon name="refresh" :size="16" /> Try another suggestion</button>
      </div>

      <h3>Message</h3>
      <textarea ref="area" v-model="text" aria-label="Message to send" :rows="Math.min(14, text.split('\n').length + 2)" />
      <p v-if="done" class="copied-note" role="status"><Icon name="check" :size="18" /> Copied. Paste it into Messenger.</p>
      <p v-if="copyFailed" class="notice err" role="alert">
        <Icon name="alert" :size="16" /> Couldn't copy automatically. The text is selected, so press Ctrl+C (or long-press and Copy).
      </p>
    </template>

    <div class="actions fr-actions">
      <button type="button" @click="state.step = 1"><Icon name="left" :size="16" /> Edit</button>
      <button type="button" @click="resetFlow">New request</button>
      <button v-if="!res.none" class="primary" :class="{ 'is-copied': copied }" type="button" @click="copy"><Icon :name="copied ? 'check' : 'copy'" :size="16" /> {{ copied ? 'Copied!' : 'Copy message' }}</button>
    </div>
  </section>
</template>
