<script setup>
// Step 1: who needs a reliever, which day, which room, which hours.
import { ref, computed, onMounted, watchEffect } from 'vue';
import Icon from './Icon.vue';
import FindingLoader from './FindingLoader.vue';
import { DAY_NAMES, fmtRange, fmtTime, findUniqueName, niceName } from '../lib/schedule.js';
import { dutyBlocks } from '../lib/relieve.js';
import { state, isStaff, triesLeft, refreshTries, chooseWho, setDate, runRequest, requestProblem, roomClasses, dayOfDate } from '../store.js';

const query = ref('');
const searching = ref(false); // changing who the request is for

const admin = computed(() => isStaff()); // admins and supervisors may look up anyone
const tries = computed(() => triesLeft()); // null = no limit
onMounted(refreshTries); // the admin may have added some since this page was opened
const sa = computed(() => state.model.sas.find((s) => s.name === state.req.who) || null);
const account = computed(() => state.model.sas.find((s) => s.name === state.profile.name) || null);
const day = computed(() => dayOfDate(state.req.date));
const use24 = computed(() => state.prefs.use24);

// the account already knows who you are: pre-select it (the admin chooses anyone)
watchEffect(() => { if (!admin.value && account.value && !state.req.who) chooseWho(account.value.name); });

const words = (q) => q.toLowerCase().split(/[^a-z0-9ñ]+/).filter(Boolean);
// the admin may browse names; everyone else only ever sees one unambiguous full-name match
const adminHits = computed(() => {
  const w = words(query.value);
  if (!admin.value || !w.length) return [];
  return state.model.sas.filter((s) => w.every((x) => s.name.toLowerCase().includes(x))).slice(0, 8);
});
const uniqueHit = computed(() => (!admin.value ? findUniqueName(query.value, state.model.sas) : null));

function pick(s) { chooseWho(s.name); query.value = ''; searching.value = false; }

// ----- the form -----
const blocks = computed(() => (sa.value && day.value ? dutyBlocks(sa.value, day.value) : []));
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toMin = (v) => { const [h, m] = String(v).split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : 0; };
const onBlock = (b) => state.req.start === b.start && state.req.end === b.end;

const rooms = computed(() => [...new Set(state.labs.map((l) => l.lab))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
const classes = computed(() => (day.value ? roomClasses(state.req.room.trim(), day.value) : []));
const roomKnown = computed(() => state.labs.some((l) => l.lab === state.req.room.trim()));
const problem = computed(() => requestProblem());
</script>

<template>
  <FindingLoader v-if="state.finding" />
  <section v-else class="card fr-form">
    <div class="card-head">
      <span class="badge-icon"><Icon name="user" /></span>
      <div>
        <h2>Who needs a reliever?</h2>
        <p class="muted">Choose the student, the day and the hours. Finding Memo finds who is free.</p>
      </div>
    </div>

    <p v-if="tries === 0" class="notice err" role="alert">
      <Icon name="alert" :size="16" /> You have used all your tries. Each extra try costs ₱5: ask the admin to add more.
    </p>
    <p v-else-if="tries !== null" class="tries-line">
      <Icon name="clock" :size="15" /> <b>{{ tries }}</b> {{ tries === 1 ? 'try' : 'tries' }} left. Each time you press Find relievers uses one.
    </p>

    <!-- 1. who -->
    <div class="fr-block">
      <label class="fr-label" for="fr-who">Student assistant</label>
      <div v-if="sa && !searching" class="fr-who">
        <b>{{ niceName(sa.name) }}</b>
        <button type="button" class="link small" @click="searching = true">{{ admin ? 'Change' : 'Find for someone else' }}</button>
      </div>
      <template v-else>
        <input id="fr-who" v-model="query" type="text" class="search" autocomplete="off"
          :placeholder="admin ? 'Type a name' : 'Full name as written in the schedule'"
          @keydown.enter="(admin ? adminHits[0] : uniqueHit) && pick(admin ? adminHits[0] : uniqueHit)" />
        <div v-if="admin && adminHits.length" class="fr-hits">
          <button v-for="s in adminHits" :key="s.name" type="button" @click="pick(s)">{{ niceName(s.name) }}</button>
        </div>
        <div v-else-if="uniqueHit" class="chips">
          <button class="primary" type="button" @click="pick(uniqueHit)"><Icon name="check" :size="16" /> {{ niceName(uniqueHit.name) }}</button>
        </div>
        <p v-else-if="query.trim()" class="muted small">
          {{ admin ? 'No one matches.' : "Keep typing the full name. Other students' names are private, so nothing is listed." }}
        </p>
        <button v-if="sa" type="button" class="link small" @click="searching = false; query = ''">Keep {{ niceName(sa.name) }}</button>
      </template>
    </div>

    <template v-if="sa">
      <!-- 2. when -->
      <div class="fr-block">
        <label class="fr-label" for="fr-date">Date</label>
        <input id="fr-date" type="date" class="fr-input" :value="state.req.date" @change="setDate($event.target.value)" />
        <p v-if="day" class="muted small">{{ DAY_NAMES[day] }}</p>
        <p v-else class="warn small">There is no duty on Sunday. Choose Monday to Saturday.</p>
      </div>

      <!-- 3. hours -->
      <div class="fr-block">
        <span class="fr-label">Hours that need a reliever</span>
        <div v-if="blocks.length" class="fr-chips">
          <button v-for="b in blocks" :key="b.start" type="button" class="fr-chip" :class="{ on: onBlock(b) }" :aria-pressed="onBlock(b)"
            @click="state.req.start = b.start; state.req.end = b.end">
            <small>Duty</small>{{ fmtRange(b.start, b.end, use24) }}
          </button>
        </div>
        <p v-else-if="day" class="muted small">{{ niceName(sa.name) }} has no duty on {{ DAY_NAMES[day] }}. You can still type the hours.</p>
        <div class="fr-times">
          <label>From <input type="time" class="fr-input" :value="hhmm(state.req.start)" @change="state.req.start = toMin($event.target.value)" /></label>
          <label>To <input type="time" class="fr-input" :value="hhmm(state.req.end)" @change="state.req.end = toMin($event.target.value)" /></label>
        </div>
        <p v-if="state.req.end <= state.req.start" class="warn small">The end time must be later than the start time.</p>
      </div>

      <!-- 4. room -->
      <div class="fr-block">
        <label class="fr-label" for="fr-room">Room</label>
        <input id="fr-room" v-model="state.req.room" type="text" class="fr-input" list="fr-rooms" placeholder="e.g. 2309" autocomplete="off" />
        <datalist id="fr-rooms"><option v-for="r in rooms" :key="r" :value="r" /></datalist>
        <p v-if="state.req.room.trim() && day && classes.length" class="muted small">
          Classes in {{ state.req.room }} on {{ DAY_NAMES[day] }}:
          {{ classes.map((c) => fmtRange(c.start, c.end, use24)).join(', ') }}
        </p>
        <p v-else-if="state.req.room.trim() && day && roomKnown" class="muted small">No class in {{ state.req.room }} on {{ DAY_NAMES[day] }}.</p>
        <p v-else-if="state.req.room.trim() && state.labs.length" class="warn small">
          Room {{ state.req.room }} is not in the room schedule, so its class times are unknown.
        </p>
        <label class="fr-switch">
          <input v-model="state.req.onlyClass" type="checkbox" :disabled="!roomKnown" />
          <span>Only while the room has a class <small class="muted">(otherwise the whole {{ fmtTime(state.req.start, use24) }} – {{ fmtTime(state.req.end, use24) }} is covered)</small></span>
        </label>
      </div>
    </template>

    <p v-if="sa && problem" class="notice err" role="alert"><Icon name="alert" :size="16" /> {{ problem }}</p>
    <div class="actions fr-actions">
      <button class="primary lg wide" :disabled="!sa || !!problem || tries === 0" @click="runRequest">
        <Icon name="sparkles" :size="18" /> Find relievers
      </button>
    </div>
  </section>
</template>
