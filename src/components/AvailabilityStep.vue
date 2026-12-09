<script setup>
// Availability (admin and supervisors): who is on duty or in class on a day, and when each laboratory has a class.
import { computed, ref, watch } from 'vue';
import Icon from './Icon.vue';
import Combobox from './Combobox.vue';
import { DAYS, DAY_NAMES, fmtRange, fmtTime, niceName, initialsOf } from '../lib/schedule.js';
import { listAvailability, roomSchedules } from '../lib/availability.js';
import { state } from '../store.js';

const PER_PAGE = 10;
const BAR_FROM = 6 * 60; // the little timeline runs 6 AM to 8 PM
const BAR_TO = 20 * 60;

const today = new Date();
const startDay = DAYS[today.getDay() - 1] || 'MON';
const nowMin = today.getHours() * 60 + Math.round(today.getMinutes() / 30) * 30;

const tab = ref('sa'); // 'sa' = student assistants, 'labs' = laboratories only
const day = ref(startDay);
const minute = ref(nowMin >= 6 * 60 && nowMin <= 20 * 60 ? nowMin : 9 * 60);
const query = ref('');
const sort = ref('name');
const only = ref('');
const page = ref(1);
watch([tab, day, query, sort, only], () => { page.value = 1; });
watch([tab], () => { sort.value = tab.value === 'sa' ? 'name' : 'room'; only.value = ''; });

const use24 = computed(() => state.prefs.use24);
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const setMinute = (v) => { const [h, m] = String(v).split(':').map(Number); if (Number.isFinite(h)) minute.value = h * 60 + (m || 0); };

const list = computed(() => (tab.value === 'sa'
  ? listAvailability({ model: state.model, day: day.value, minute: minute.value, query: query.value, sort: sort.value, only: only.value, page: page.value, perPage: PER_PAGE, permanent: state.permanent })
  : roomSchedules({ labs: state.labs, model: state.model, day: day.value, query: query.value, sort: sort.value, page: page.value, perPage: PER_PAGE })));
watch(() => list.value.page, (p) => { if (p !== page.value) page.value = p; });

const sortOptions = computed(() => (tab.value === 'sa'
  ? [{ value: 'name', label: 'Name A to Z' }, { value: 'name-desc', label: 'Name Z to A' }, { value: 'status', label: 'On duty first' }, { value: 'room', label: 'Room' }]
  : [{ value: 'room', label: 'Room, low to high' }, { value: 'room-desc', label: 'Room, high to low' }]));
const onlyOptions = [{ v: '', t: 'All' }, { v: 'duty', t: 'On duty' }, { v: 'class', t: 'In class' }, { v: 'off', t: 'Not on duty' }];

const STATUS = { duty: 'On duty', class: 'In class', off: 'Not on duty' };
const ranges = (l) => l.map((x) => `${fmtTime(x.start, use24.value)} to ${fmtTime(x.end, use24.value)}`).join(', ');
const pos = (m) => `${Math.min(100, Math.max(0, ((m - BAR_FROM) / (BAR_TO - BAR_FROM)) * 100))}%`;
const wide = (x) => `${(Math.max(0, Math.min(x.end, BAR_TO) - Math.max(x.start, BAR_FROM)) / (BAR_TO - BAR_FROM)) * 100}%`;
const left = (x) => pos(x.start);
const inClass = (r) => r.classes.some((c) => c.start <= minute.value && minute.value < c.end);
const sasText = (names) => names.map((n) => niceName(n).split(' ')[0]).join(', ');
</script>

<template>
  <section class="card av">
    <div class="card-head">
      <span class="badge-icon"><Icon name="clock" /></span>
      <div>
        <h2>Availability</h2>
        <p class="muted">When each student assistant is on duty or in class, from the schedule you imported.</p>
      </div>
    </div>

    <div class="av-tabs" role="tablist" aria-label="What to show">
      <button type="button" role="tab" :aria-selected="tab === 'sa'" :class="{ on: tab === 'sa' }" @click="tab = 'sa'"><Icon name="users" :size="16" /> Student assistants</button>
      <button type="button" role="tab" :aria-selected="tab === 'labs'" :class="{ on: tab === 'labs' }" @click="tab = 'labs'"><Icon name="calendar" :size="16" /> Only laboratories</button>
    </div>

    <div class="av-days" role="group" aria-label="Day">
      <button v-for="d in DAYS" :key="d" type="button" class="av-day" :class="{ on: day === d }" :aria-pressed="day === d" :title="DAY_NAMES[d]" @click="day = d">{{ d.charAt(0) + d.slice(1).toLowerCase() }}</button>
    </div>

    <div class="av-tools">
      <label class="av-search">
        <input v-model="query" type="search" :placeholder="tab === 'sa' ? 'Search a name or room' : 'Search a room'" :aria-label="tab === 'sa' ? 'Search names or rooms' : 'Search rooms'" />
      </label>
      <Combobox v-model="sort" :options="sortOptions" :searchable="false" aria-label="Sort by" />
      <label class="av-at">At <input type="time" class="fr-input" :value="hhmm(minute)" aria-label="Time to check" @change="setMinute($event.target.value)" /></label>
    </div>

    <div v-if="tab === 'sa'" class="av-only" role="group" aria-label="Show">
      <button v-for="o in onlyOptions" :key="o.v" type="button" class="av-chip" :class="{ on: only === o.v }" :aria-pressed="only === o.v" @click="only = o.v">{{ o.t }}</button>
    </div>

    <p class="av-count muted" role="status">
      {{ list.total }} {{ tab === 'sa' ? (list.total === 1 ? 'student assistant' : 'student assistants') : (list.total === 1 ? 'laboratory' : 'laboratories') }} · {{ DAY_NAMES[day] }} · at {{ fmtTime(minute, use24) }}
    </p>

    <p class="av-legend muted" aria-hidden="true">
      Each bar runs {{ fmtTime(BAR_FROM, use24) }} to {{ fmtTime(BAR_TO, use24) }}:
      <span v-if="tab === 'sa'" class="av-k duty">Duty</span> <span class="av-k class">Class</span> <span class="av-nowkey" /> the time you chose
    </p>

    <!-- student assistants -->
    <ul v-if="tab === 'sa'" class="av-list">
      <li v-for="r in list.rows" :key="r.name" class="av-row" :class="r.status">
        <span class="avatar" aria-hidden="true">{{ initialsOf(r.name) }}</span>
        <div class="av-main">
          <div class="av-top">
            <b>{{ niceName(r.name) }}</b>
            <span v-if="r.room" class="muted">Room {{ r.room }}</span>
            <span class="av-badge" :class="r.status">{{ STATUS[r.status] }}</span>
          </div>
          <p class="av-line"><span class="av-k duty">Duty Time</span> {{ r.duty.length ? ranges(r.duty) : 'none on ' + DAY_NAMES[day] }}</p>
          <p v-if="r.classes.length" class="av-line"><span class="av-k class">Class Hour</span> {{ ranges(r.classes) }}</p>
          <p v-if="r.permanent.length" class="av-line"><span class="av-k perm">Permanent</span> {{ r.permanent.map((p) => `Room ${p.room}, ${fmtRange(p.start, p.end, use24)}`).join(' · ') }}</p>
          <div class="av-bar" aria-hidden="true">
            <i v-for="(x, i) in r.duty" :key="'d' + i" class="av-seg duty" :style="{ left: left(x), width: wide(x) }" />
            <i v-for="(x, i) in r.classes" :key="'c' + i" class="av-seg class" :style="{ left: left(x), width: wide(x) }" />
            <i class="av-now" :style="{ left: pos(minute) }" />
          </div>
        </div>
      </li>
    </ul>

    <!-- laboratories only -->
    <ul v-else class="av-list">
      <li v-for="r in list.rows" :key="r.room" class="av-row" :class="inClass(r) ? 'class' : 'duty'">
        <span class="avatar av-room" aria-hidden="true">{{ r.room }}</span>
        <div class="av-main">
          <div class="av-top">
            <b>Room {{ r.label }}</b>
            <span class="av-badge" :class="inClass(r) ? 'class' : 'duty'">{{ inClass(r) ? 'Class now' : 'No class' }}</span>
          </div>
          <p class="av-line"><span class="av-k class">Class Hour</span> {{ r.classes.length ? ranges(r.classes) : 'no class on ' + DAY_NAMES[day] }}</p>
          <p v-if="r.sas.length" class="av-line"><span class="av-k duty">S.A</span> {{ sasText(r.sas) }}</p>
          <div class="av-bar" aria-hidden="true">
            <i v-for="(x, i) in r.classes" :key="'c' + i" class="av-seg class" :style="{ left: left(x), width: wide(x) }" />
            <i class="av-now" :style="{ left: pos(minute) }" />
          </div>
        </div>
      </li>
    </ul>

    <p v-if="tab === 'labs' && !state.labs.length" class="notice" role="status">
      <Icon name="info" :size="16" /> The laboratory schedule has not been imported yet, so every laboratory shows as free.
    </p>
    <p v-if="!list.rows.length" class="notice" role="status">
      <Icon name="info" :size="16" />
      Nothing matches your search.
    </p>

    <nav v-if="list.pages > 1" class="av-pages" aria-label="Pages">
      <button type="button" :disabled="list.page <= 1" @click="page = list.page - 1"><Icon name="left" :size="16" /> Previous</button>
      <span>Page {{ list.page }} of {{ list.pages }}</span>
      <button type="button" :disabled="list.page >= list.pages" @click="page = list.page + 1">Next <Icon name="right" :size="16" /></button>
    </nav>
  </section>
</template>
