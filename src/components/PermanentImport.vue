<script setup>
// Import the department's workbook and read ONLY its "Permanent Reliever" tab. The names in it are first names and
// nicknames, so they are matched to real S.A names here and checked once; the choices are remembered for the next import.
import { computed, ref } from 'vue';
import Icon from './Icon.vue';
import Combobox from './Combobox.vue';
import { parsePermanentWorkbook } from '../lib/parsePermanent.js';
import { resolveAliases, applyAliases } from '../lib/permanent.js';
import ImportMode from './ImportMode.vue';
import { mergePermanent } from '../lib/mergeImport.js';
import { loadAliases, savePermanent } from '../lib/db.js';
import { niceName } from '../lib/schedule.js';
import { state, showToast } from '../store.js';

const MAX_BYTES = 20 * 1024 * 1024;
const SKIP = '__skip';
const input = ref(null);
const busy = ref('');
const error = ref('');
const parsed = ref(null); // { assignments, rooms, noReliever, unreadable }
const rows = ref([]); // one per nickname in the file
const choice = ref({}); // alias -> full name | SKIP | '' (not chosen yet)
const saved = ref(false);
const mode = ref('new'); // new = replace the saved permanent schedule, add = add these rooms to it
const remembered = ref({});

const names = computed(() => (state.model ? state.model.sas.map((s) => s.name) : []));
const options = computed(() => [
  { value: SKIP, label: 'Skip: not on this schedule' },
  ...names.value.map((n) => ({ value: n, label: niceName(n) })).sort((a, b) => a.label.localeCompare(b.label)),
]);
const ORDER = { many: 0, none: 0, guess: 1, saved: 2, exact: 2, skip: 3 };
const sorted = computed(() => [...rows.value].sort((a, b) => (ORDER[a.status] - ORDER[b.status]) || a.alias.localeCompare(b.alias)));
const pending = computed(() => rows.value.filter((r) => !choice.value[r.alias]));
const toCheck = computed(() => rows.value.filter((r) => r.status === 'guess').length);

const current = computed(() => ({
  count: state.permanent.length,
  rooms: new Set(state.permanent.map((p) => p.room)).size,
  at: state.permanentAt ? new Date(state.permanentAt).toLocaleDateString() : '',
}));

async function handle(file) {
  if (!file) return;
  error.value = ''; saved.value = false;
  try {
    if (!/\.(xlsx|xls)$/i.test(file.name)) throw new Error('Choose the department workbook (.xlsx).');
    if (file.size > MAX_BYTES) throw new Error('File is too large (max 20 MB).');
    if (!state.model) throw new Error('Import the S.A schedule first, so the names can be matched.');
    busy.value = 'Reading the Permanent Reliever tab...';
    const p = await parsePermanentWorkbook(await file.arrayBuffer());
    if (!p.assignments.length) throw new Error('No assignments were found in the Permanent Reliever tab.');
    const counts = {};
    for (const a of p.assignments) counts[a.alias] = (counts[a.alias] || 0) + 1;
    remembered.value = await loadAliases();
    rows.value = resolveAliases(Object.entries(counts).map(([alias, count]) => ({ alias, count })), names.value, remembered.value);
    // pre-fill what is certain or likely; the rest must be chosen by a person
    choice.value = Object.fromEntries(rows.value.map((r) => [r.alias, r.status === 'skip' ? SKIP : ['exact', 'saved', 'guess'].includes(r.status) ? r.name : '']));
    parsed.value = p;
  } catch (e) {
    error.value = e.message; parsed.value = null; rows.value = [];
  } finally {
    busy.value = '';
    if (input.value) input.value.value = '';
  }
}

const mapping = () => Object.fromEntries(rows.value.map((r) => [r.alias, choice.value[r.alias] === SKIP ? '' : choice.value[r.alias]]));
const mergeInfo = computed(() => (mode.value === 'add' && parsed.value && state.permanent.length
  ? mergePermanent(state.permanent, parsed.value.assignments.map((a) => ({ room: a.room }))) : null));
async function save() {
  busy.value = 'Saving the permanent reliever schedule...';
  error.value = '';
  try {
    const map = mapping();
    const { assignments: fresh } = applyAliases(parsed.value.assignments, map);
    const assignments = mode.value === 'add' ? mergePermanent(state.permanent, fresh).assignments : fresh;
    await savePermanent(assignments, { ...remembered.value, ...map }); // nicknames chosen earlier stay remembered
    state.permanent = assignments; state.permanentAt = new Date().toISOString();
    saved.value = true; parsed.value = null; rows.value = [];
    showToast('Permanent reliever schedule saved.');
  } catch (e) { error.value = e.message; }
  finally { busy.value = ''; }
}
</script>

<template>
  <div class="labbox pm">
    <h3><Icon name="users" :size="16" /> Permanent relievers <span class="pill">recommended</span></h3>
    <p class="muted small">
      Some S.A are assigned to a room that has no reliever of its own. While they are committed there, they must not be suggested as a
      temporary reliever. Choose the department workbook: only its <b>Permanent Reliever</b> tab is read.
    </p>
    <p v-if="current.count && !parsed" class="notice" role="status">
      <Icon name="check" :size="16" /> {{ current.count }} permanent assignments in {{ current.rooms }} rooms are saved<template v-if="current.at"> ({{ current.at }})</template>.
    </p>

    <ImportMode v-if="current.count" v-model="mode" noun="permanent schedule" unit="rooms" />
    <div class="actions tight">
      <button type="button" :disabled="!!busy" @click="input?.click()"><Icon name="upload" :size="16" /> {{ current.count ? 'Choose a new file' : 'Choose the workbook' }}</button>
      <input ref="input" type="file" hidden accept=".xlsx,.xls" @change="handle($event.target.files[0])" />
    </div>
    <p v-if="busy" class="notice" role="status"><Icon name="clock" :size="16" /> {{ busy }}</p>
    <p v-if="error" class="notice err" role="alert"><Icon name="alert" :size="16" /> {{ error }}</p>

    <template v-if="parsed">
      <div class="stats">
        <div><b>{{ parsed.assignments.length }}</b><span>Assignments</span></div>
        <div><b>{{ parsed.rooms.length }}</b><span>Rooms</span></div>
        <div><b>{{ rows.length }}</b><span>Names</span></div>
      </div>
      <p v-if="mergeInfo" class="notice merge-note" role="status">
        <Icon name="info" :size="16" />
        Added to the saved schedule: {{ mergeInfo.added.length }} new rooms, {{ mergeInfo.updated.length }} updated, {{ mergeInfo.kept.length }} kept as they were.
      </p>
      <p v-if="parsed.noReliever" class="muted small">{{ parsed.noReliever }} rows are marked N/A (nobody assigned) and are ignored.</p>
      <p v-if="parsed.unreadable.length" class="warn small"><Icon name="alert" :size="14" /> {{ parsed.unreadable.length }} rows could not be read (for example: {{ parsed.unreadable[0].text }}).</p>

      <h3>Who is who?</h3>
      <p class="muted small">The sheet uses first names and nicknames. Check each one once; your choices are remembered for the next import.<template v-if="toCheck"> Yellow means a guess.</template></p>
      <ul class="pm-list">
        <li v-for="r in sorted" :key="r.alias" class="pm-row" :class="r.status">
          <div class="pm-alias"><b>{{ r.alias }}</b><small class="muted">{{ r.count }} {{ r.count === 1 ? 'time' : 'times' }}</small></div>
          <span class="pm-chip" :class="r.status">{{ { exact: 'Matched', saved: 'Remembered', guess: 'Check', many: 'Choose', none: 'Choose', skip: 'Skipped' }[r.status] }}</span>
          <Combobox v-model="choice[r.alias]" class="pm-pick" :options="options" placeholder="Choose the S.A" :aria-label="`Who is ${r.alias}`" />
        </li>
      </ul>
      <p v-if="pending.length" class="warn small"><Icon name="alert" :size="14" /> Choose or skip {{ pending.length }} more {{ pending.length === 1 ? 'name' : 'names' }}: {{ pending.map((r) => r.alias).join(', ') }}.</p>
      <div class="actions tight">
        <button class="primary" :disabled="!!busy || pending.length > 0" @click="save"><Icon name="check" :size="16" /> Save permanent schedule</button>
        <button type="button" :disabled="!!busy" @click="parsed = null; rows = []">Cancel</button>
      </div>
    </template>
  </div>
</template>
