<script setup>
// Step 1: who needs a reliever, which day, which room, which hours.
import { ref, computed, onMounted, watchEffect } from 'vue';
import Icon from './Icon.vue';
import FindingLoader from './FindingLoader.vue';
import Combobox from './Combobox.vue';
import { DAY_NAMES, fmtRange, fmtTime, findUniqueName, niceName } from '../lib/schedule.js';
import { requestBlocks, roomOf } from '../lib/relieve.js';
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

// admins and supervisors choose from the whole list; everyone else only ever sees one unambiguous full-name match
const staffOptions = computed(() => (admin.value
  ? state.model.sas.map((s) => ({ value: s.name, label: niceName(s.name), hint: roomOf(s) ? `Room ${roomOf(s)}` : '' }))
    .sort((a, b) => a.label.localeCompare(b.label)) : []));
const pickName = (o) => { chooseWho(o.value); searching.value = false; };
const uniqueHit = computed(() => (!admin.value ? findUniqueName(query.value, state.model.sas) : null));

function pick(s) { chooseWho(s.name); query.value = ''; searching.value = false; }

// ----- the form -----
// what this person could need relief for on that day: their own duty, and the rooms they cover as a PERMANENT reliever
const blocks = computed(() => (sa.value && day.value ? requestBlocks(state.model, state.permanent, sa.value.name, day.value) : []));
const coverProblem = computed(() => requestProblem(state.req, blocks.value));
// Several blocks can be chosen: tap each one. Until something is tapped, the block that matches the times below counts as chosen.
const implicit = computed(() => blocks.value.filter((b) => state.req.start === b.start && state.req.end === b.end && (!b.room || state.req.room.trim() === b.room)).slice(0, 1));
const pickedKeys = computed(() => state.req.picked ?? implicit.value.map(keyOf));
const pickedBlocks = computed(() => blocks.value.filter((b) => pickedKeys.value.includes(keyOf(b))));
const multi = computed(() => pickedBlocks.value.length > 1);
function toggle(b) {
  const k = keyOf(b);
  const cur = [...pickedKeys.value];
  const next = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
  state.req.picked = next;
  if (next.length === 1) pickBlock(blocks.value.find((x) => keyOf(x) === next[0])); // one block: the times and room below follow it
}
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toMin = (v) => { const [h, m] = String(v).split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : 0; };
const keyOf = (b) => `${b.kind}|${b.room}|${b.start}|${b.end}`;
function pickBlock(b) { state.req.start = b.start; state.req.end = b.end; if (b.room) state.req.room = b.room; }

const roomOptions = computed(() => rooms.value.map((r) => ({ value: r, label: r })));
const rooms = computed(() => [...new Set(state.labs.map((l) => l.lab))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
const classes = computed(() => (day.value ? roomClasses(state.req.room.trim(), day.value) : []));
const roomKnown = computed(() => state.labs.some((l) => l.lab === state.req.room.trim()));
const problem = computed(() => (multi.value ? requestProblem(state.req, pickedBlocks.value)
  : state.req.picked && !state.req.picked.length ? 'Choose at least one block, or type the hours.' : requestProblem()));
const run = () => runRequest(multi.value ? pickedBlocks.value : null);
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
        <Combobox v-if="admin" id="fr-who" :options="staffOptions" placeholder="Choose or type a name" aria-label="Student assistant"
          empty-text="No one matches" @select="pickName" />
        <template v-else>
          <input id="fr-who" v-model="query" type="text" class="search" autocomplete="off"
            placeholder="Full name as written in the schedule" @keydown.enter="uniqueHit && pick(uniqueHit)" />
          <div v-if="uniqueHit" class="chips">
            <button class="primary" type="button" @click="pick(uniqueHit)"><Icon name="check" :size="16" /> {{ niceName(uniqueHit.name) }}</button>
          </div>
          <p v-else-if="query.trim()" class="muted small">Keep typing the full name. Other students' names are private, so nothing is listed.</p>
        </template>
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
        <p v-if="blocks.length > 1" class="muted small fr-hint">Tap one block, or several, then press Find relievers.</p>
        <div v-if="blocks.length" class="fr-chips">
          <button v-for="b in blocks" :key="b.kind + b.start + b.room" type="button" class="fr-chip" :class="{ on: pickedKeys.includes(keyOf(b)), perm: b.kind === 'permanent' }" :aria-pressed="pickedKeys.includes(keyOf(b))"
            @click="toggle(b)">
            <small>{{ b.kind === 'permanent' ? 'Permanent' : 'Duty' }}<template v-if="b.room"> · Room {{ b.room }}</template></small>{{ fmtRange(b.start, b.end, use24) }}
          </button>
        </div>
        <button v-if="blocks.length > 1" type="button" class="fr-cover" :disabled="!sa || !!coverProblem || tries === 0" @click="runRequest(blocks)">
          <Icon name="sparkles" :size="18" />
          <span><b>Cover all duty</b><small>One click: find relievers for all {{ blocks.length }} blocks above, no need to set the times</small></span>
        </button>
        <p v-else-if="day" class="muted small">{{ niceName(sa.name) }} has no duty on {{ DAY_NAMES[day] }}. You can still type the hours.</p>
        <div v-if="!multi" class="fr-times">
          <label>From <input type="time" class="fr-input" :value="hhmm(state.req.start)" @change="state.req.start = toMin($event.target.value)" /></label>
          <label>To <input type="time" class="fr-input" :value="hhmm(state.req.end)" @change="state.req.end = toMin($event.target.value)" /></label>
        </div>
        <p v-if="!multi && state.req.end <= state.req.start" class="warn small">The end time must be later than the start time.</p>
      </div>

      <!-- 4. room (several blocks bring their own rooms and times) -->
      <div v-if="multi" class="fr-block">
        <p class="notice" role="status"><Icon name="check" :size="16" /> {{ pickedBlocks.length }} blocks are chosen. Each one is covered for its own room and time.</p>
        <label class="fr-switch">
          <input v-model="state.req.onlyClass" type="checkbox" />
          <span>Only while each room has a class <small class="muted">(otherwise the whole time of every block is covered)</small></span>
        </label>
      </div>
      <div v-else class="fr-block">
        <label class="fr-label" for="fr-room">Room</label>
        <Combobox id="fr-room" v-model="state.req.room" :options="roomOptions" free placeholder="e.g. 2309" aria-label="Room" empty-text="Not in the room schedule" />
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
      <button class="primary lg wide" :disabled="!sa || !!problem || tries === 0" @click="run">
        <Icon name="sparkles" :size="18" /> {{ multi ? `Find relievers for ${pickedBlocks.length} blocks` : 'Find relievers' }}
      </button>
    </div>
  </section>
</template>
