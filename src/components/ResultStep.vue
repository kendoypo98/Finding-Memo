<script setup>
// Step 2: who covers which stretch, and the message to send.
import { ref, computed, watch } from 'vue';
import Icon from './Icon.vue';
import ReliefPart from './ReliefPart.vue';
import { DAY_NAMES, fmtRange, niceName } from '../lib/schedule.js';
import { buildMessage, formatDate } from '../lib/message.js';
import { state, tryAnother, resetFlow, allBlocks } from '../store.js';
import { burst } from '../lib/confetti.js';
import { sfx } from '../lib/sfx.js';

const req = computed(() => state.req);
const res = computed(() => state.result);
const use24 = computed(() => state.prefs.use24);
const parts = computed(() => res.value?.parts || []);
const multi = computed(() => parts.value.length > 1 || !!req.value.blocks?.length);
const allDuty = computed(() => !req.value.blocks || req.value.blocks.length === allBlocks().length);
const allNone = computed(() => parts.value.length > 0 && parts.value.every((p) => p.none));
const roomsText = (gaps) => [...new Set(gaps.map((g) => g.room))].join(', ');

const message = computed(() => (res.value && parts.value.some((p) => p.segments.length)
  ? buildMessage({ me: req.value.who, day: res.value.day, date: req.value.date, parts: parts.value, tpl: state.prefs.tpl, use24: use24.value })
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

const anyAssigned = computed(() => parts.value.some((p) => p.segments.some((s) => s.name)));
</script>

<template>
  <section class="card fr-result">
    <div class="card-head">
      <span class="badge-icon"><Icon name="swap" /></span>
      <div>
        <h2>Relievers for {{ niceName(req.who) }}</h2>
        <p v-if="multi" class="muted">
          {{ allDuty ? 'All duty' : 'Selected blocks' }} · {{ DAY_NAMES[res.day] }}, {{ formatDate(req.date) }} · {{ parts.length }} {{ parts.length === 1 ? 'block' : 'blocks' }}
          <template v-if="req.onlyClass"> · only while the rooms have a class</template>
        </p>
        <p v-else class="muted">
          Room {{ req.room }} · {{ DAY_NAMES[res.day] }}, {{ formatDate(req.date) }} · {{ fmtRange(req.start, req.end, use24) }}
          <template v-if="req.onlyClass"> · only while the room has a class</template>
        </p>
      </div>
    </div>

    <p v-if="allNone" class="notice" role="status">
      <Icon name="check" :size="16" /> {{ multi ? 'The rooms have' : 'Room ' + req.room + ' has' }} no class during these hours, so no reliever is needed.
    </p>

    <template v-else>
      <template v-if="multi">
        <p v-if="res.complete" class="notice fr-ok" role="status"><Icon name="check" :size="16" /> {{ allDuty ? 'All duty' : 'Every selected block' }} is covered.</p>
        <p v-else class="notice err" role="status">
          <Icon name="alert" :size="16" /> No available S.A for some of the time in room {{ roomsText(res.gaps) }}.
        </p>
      </template>

      <ReliefPart v-for="(p, i) in parts" :key="i + '|' + p.room + '|' + p.start" :part="p" :index="i" :multi="multi" />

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
      <button v-if="!allNone" class="primary" :class="{ 'is-copied': copied }" type="button" @click="copy"><Icon :name="copied ? 'check' : 'copy'" :size="16" /> {{ copied ? 'Copied!' : 'Copy message' }}</button>
    </div>
  </section>
</template>
