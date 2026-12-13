<script setup>
import { ref, computed, watch } from 'vue';
import Icon from './Icon.vue';
import { parseSpreadsheet } from '../lib/parseSheet.js';
import { extractSchedule, checkSchedule } from '../lib/ai.js';
import { parseLabWorkbook } from '../lib/parseLabSheet.js';
import PermanentImport from './PermanentImport.vue';
import ImportMode from './ImportMode.vue';
import { mergeSchedule, mergeLabs } from '../lib/mergeImport.js';
import { roomOf } from '../lib/relieve.js';
import { saveSchedule, saveLabs } from '../lib/db.js';
import { validateModel, DAYS, DAY_NAMES, fmtRange } from '../lib/schedule.js';
import { state } from '../store.js';

const MAX_SHEET_BYTES = 10 * 1024 * 1024;
const initials = (name) => name.split(/\s+/).map((w) => (w[0] || '').toUpperCase() + '.').join(' ');

const input = ref(null);
const labInput = ref(null);
const buf = ref(null); // last Excel file, so the column switch can re-read it
const firstIsRight = ref(false); // this department's sheet: the first name of a pair is the LEFT column
const busy = ref('');
const error = ref('');
const saved = ref(false);
const aiWarnings = ref([]);
const labBusy = ref('');
const labMsg = ref({ error: '', warnings: [], saved: false });

const model = computed(() => state.model);
const dragging = ref(false);
// the setup checklist: both parts must be saved before students can use the app
const scheduleDone = computed(() => saved.value || !!state.uploadedAt);
const labsDone = computed(() => labMsg.value.saved || labsLoaded.value);
// Student names are confidential: warnings only ever show initials.
const mask = (text) => (model.value ? model.value.sas.reduce((t, s) => t.split(s.name).join(initials(s.name)), text) : text);
const issues = computed(() => (model.value ? validateModel(model.value).filter((i) => i.level === 'warn') : []));
const count = (type) => model.value.sas.reduce((n, s) => n + s.shifts.filter((x) => x.type === type).length, 0);
const onDutyPerDay = (d) => model.value.sas.filter((s) => s.shifts.some((x) => x.day === d && x.type === 'duty')).length;

// New = the file replaces the saved schedule. Add = the file is added to the saved one (new S.A added, S.A in the file updated).
const mode = ref('new');
const incoming = ref(null); // what the file contains
const baseModel = ref(null); // the saved schedule, while a file is waiting to be saved
const unsaved = ref(false);
const mergeInfo = ref(null);
const canAdd = computed(() => !!state.uploadedAt || !!baseModel.value);
function applyIncoming() {
  if (!incoming.value) return;
  if (mode.value === 'add' && baseModel.value) {
    const r = mergeSchedule(baseModel.value, incoming.value);
    state.model = r.model; mergeInfo.value = r;
  } else {
    state.model = incoming.value; mergeInfo.value = null;
  }
  saved.value = false;
}
function useIncoming(m) {
  if (!unsaved.value) baseModel.value = state.uploadedAt ? state.model : null;
  unsaved.value = true;
  incoming.value = m;
  applyIncoming();
}
watch(mode, applyIncoming);

async function readSheet(buffer, right) {
  const parsed = await parseSpreadsheet(buffer, { firstIsRight: right });
  if (!parsed.sas.length) throw new Error('No schedule found in this file. Duty must be filled yellow and class hours blue, and the sheet should be named "ITO". See "What the file should look like" below.');
  useIncoming(parsed);
  busy.value = 'Checking the schedule with AI...';
  try { aiWarnings.value = await checkSchedule(parsed); }
  catch (e) { aiWarnings.value = [`AI check skipped: ${e.message}`]; }
}

async function handleFile(file) {
  if (!file) return;
  error.value = '';
  aiWarnings.value = [];
  const name = file.name.toLowerCase();
  try {
    if (/\.(xlsx|xls)$/.test(name)) {
      if (file.size > MAX_SHEET_BYTES) throw new Error('File is too large (max 10 MB).');
      busy.value = 'Reading spreadsheet (ITO department)...';
      const buffer = await file.arrayBuffer();
      buf.value = buffer;
      await readSheet(buffer, firstIsRight.value);
    } else if (file.type.startsWith('image/')) {
      busy.value = 'AI is reading the screenshot (yellow = duty, blue = class)...';
      const { model: m, warnings } = await extractSchedule(file, firstIsRight.value);
      if (!m.sas.length) throw new Error(warnings[0] || 'The AI could not find the ITO department schedule in that picture.');
      buf.value = null;
      useIncoming(m);
      aiWarnings.value = [...warnings, 'Read from a picture by AI: please double-check the times. The Excel file is always more accurate.'];
    } else {
      throw new Error('Unsupported file. Use an .xlsx / .xls file or a PNG/JPEG screenshot.');
    }
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = '';
    if (input.value) input.value.value = '';
  }
}

async function changeColumns() {
  if (!buf.value) return;
  error.value = '';
  try { await readSheet(buf.value, firstIsRight.value); } catch (e) { error.value = e.message; } finally { busy.value = ''; }
}

async function save() {
  error.value = '';
  busy.value = 'Saving to the database...';
  try {
    await saveSchedule(state.model, firstIsRight.value);
    saved.value = true;
    state.uploadedAt = new Date().toISOString();
    unsaved.value = false; incoming.value = null; baseModel.value = null; mergeInfo.value = null;
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = '';
  }
}

// ----- room schedule: the room assignment Excel file (when each room has a class) -----
const labRooms = ref([]); // [{ lab, name, blocks, sheet }] from the file that was just read
const labsDirty = ref(false); // changed in this session and not saved yet
const labsLoaded = computed(() => state.labs.length > 0 && !labsDirty.value);
const MAX_LAB_BYTES = 20 * 1024 * 1024;
const labMode = ref('new');
const labIncoming = ref(null);
const labBase = ref(null);
const labInfo = ref(null);
const labCanAdd = computed(() => !!labBase.value || (state.labs.length > 0 && !labsDirty.value));
function applyLabs() {
  if (!labIncoming.value) return;
  if (labMode.value === 'add' && labBase.value) {
    const r = mergeLabs(labBase.value, labIncoming.value);
    state.labs = r.labs; labInfo.value = r;
  } else {
    state.labs = labIncoming.value; labInfo.value = null;
  }
  labsDirty.value = true;
}
watch(labMode, applyLabs);

async function handleLab(file) {
  if (!file) return;
  labMsg.value = { error: '', warnings: [], saved: false };
  try {
    if (!/\.(xlsx|xls)$/i.test(file.name)) throw new Error('Choose the room assignment Excel file (.xlsx).');
    if (file.size > MAX_LAB_BYTES) throw new Error('File is too large (max 20 MB).');
    labBusy.value = 'Reading the room schedule...';
    const { labs, rooms } = await parseLabWorkbook(await file.arrayBuffer());
    if (!labs.length) throw new Error('No room tables found. Each room needs a table headed ROOM | TIME | MON | TUES | ...');
    if (!labsDirty.value) labBase.value = state.labs.length ? state.labs : null;
    labIncoming.value = labs;
    labRooms.value = rooms;
    applyLabs();
  } catch (e) {
    labMsg.value = { error: e.message, warnings: [], saved: false };
  } finally {
    labBusy.value = '';
    if (labInput.value) labInput.value.value = '';
  }
}

const labNames = computed(() => new Set(state.labs.map((l) => l.lab)));
const sasWithoutRoom = computed(() => (model.value ? model.value.sas.filter((s) => !roomOf(s)).length : 0));
// rooms of the S.A schedule that the room file does not know (their class times stay unknown)
const roomsMissing = computed(() => (model.value && state.labs.length
  ? [...new Set(model.value.sas.map(roomOf).filter(Boolean))].filter((r) => !labNames.value.has(r)) : []));

async function saveLab() {
  labBusy.value = 'Saving the room schedule...';
  try {
    await saveLabs(state.labs);
    labMsg.value = { ...labMsg.value, error: '', saved: true }; labsDirty.value = false;
    labIncoming.value = null; labBase.value = null; labInfo.value = null;
  }
  catch (e) { labMsg.value = { ...labMsg.value, error: e.message }; }
  finally { labBusy.value = ''; }
}

function onDrop(e) { handleFile(e.dataTransfer.files[0]); }
</script>

<template>
  <section class="card">
    <div class="card-head">
      <span class="badge-icon"><Icon name="upload" /></span>
      <div>
        <h2>Import S.A schedule</h2>
        <p class="muted">Admin and supervisors only. ITO Department. Yellow cells are duty time, blue cells are class hours. A saved schedule is shared with every S.A.</p>
      </div>
    </div>

    <ul class="questlog" aria-label="Setup checklist">
      <li :class="{ done: scheduleDone }"><span class="qcheck" aria-hidden="true">✓</span> S.A schedule imported</li>
      <li :class="{ done: labsDone }"><span class="qcheck" aria-hidden="true">✓</span> Room schedule imported</li>
      <li :class="{ done: state.permanent.length > 0 }"><span class="qcheck" aria-hidden="true">✓</span> Permanent relievers imported</li>
      <li v-if="scheduleDone && labsDone" class="done ready"><span class="qcheck" aria-hidden="true">★</span> All set, students can start</li>
    </ul>

    <template v-if="canAdd">
      <ImportMode v-model="mode" noun="schedule" unit="S.A" />
    </template>

    <label class="check">
      <input v-model="firstIsRight" type="checkbox" :disabled="!buf && !!model" @change="changeColumns" />
      <span>The first name of each pair is the <b>right</b> column (the second name is the left)</span>
    </label>

    <div class="drop" :class="{ busy, over: dragging }" role="button" tabindex="0" :aria-busy="!!busy"
      aria-label="Choose the schedule file: Excel, PNG or JPEG"
      @dragover.prevent @dragenter.prevent="dragging = true" @dragleave="dragging = false"
      @drop.prevent="dragging = false; onDrop($event)" @click="input?.click()"
      @keydown.enter.prevent="input?.click()" @keydown.space.prevent="input?.click()">
      <Icon name="upload" :size="28" />
      <strong>Drop the Excel file here or click to browse</strong>
      <span class="muted">Excel (.xlsx) &middot; or a PNG/JPEG screenshot</span>
      <input ref="input" type="file" hidden accept=".xlsx,.xls,image/png,image/jpeg,image/webp" @change="handleFile($event.target.files[0])" />
    </div>
    <p v-if="busy" class="notice" role="status"><Icon name="clock" :size="16" /> {{ busy }}</p>
    <p v-if="error" class="notice err" role="alert"><Icon name="alert" :size="16" /> {{ error }}</p>
    <details class="small muted">
      <summary>What the file should look like</summary>
      <ul class="issues">
        <li>Use the sheet named <b>ITO</b> (if there is none, every sheet is tried).</li>
        <li>Each block has one or two names in its header, separated by <b>/</b>, and one column pair per day (M, T, W, TH, F, Sat).</li>
        <li><b>Yellow</b> cells are duty time and <b>blue</b> cells are class hours. White cells are free. Similar shades are accepted.</li>
        <li>If the two partners of a block come out the wrong way round, tick or untick the column box above.</li>
      </ul>
    </details>

    <template v-if="model">
      <div class="row between wrap">
        <h3>Schedule loaded<template v-if="state.uploadedAt"> (saved {{ new Date(state.uploadedAt).toLocaleDateString() }})</template></h3>
        <div class="legend"><span class="tag duty">Duty</span><span class="tag class">Class</span></div>
      </div>
      <div class="stats">
        <div><b>{{ model.sas.length }}</b><span>Student assistants</span></div>
        <div><b>{{ count('duty') }}</b><span>Duty blocks</span></div>
        <div><b>{{ count('class') }}</b><span>Class blocks</span></div>
      </div>
      <div class="daystats">
        <div v-for="d in DAYS" :key="d"><span>{{ DAY_NAMES[d].slice(0, 3) }}</span><b>{{ onDutyPerDay(d) }}</b><small>on duty</small></div>
      </div>
      <p v-if="mergeInfo" class="notice merge-note" role="status">
        <Icon name="info" :size="16" />
        Added to the saved schedule: {{ mergeInfo.added.length }} new S.A, {{ mergeInfo.updated.length }} updated, {{ mergeInfo.kept.length }} kept as they were.
      </p>
      <p v-if="mergeInfo?.orphans.length" class="warn small">
        <Icon name="alert" :size="14" /> {{ mergeInfo.orphans.length }} S.A kept from the saved schedule lost their partner because the new file pairs the partner with someone else. Check their pairs.
      </p>
      <p class="muted small row gap"><Icon name="lock" :size="14" /> Names are not shown to other S.A in the app, but every signed-in account can read the schedule data.</p>
      <ul v-if="issues.length || aiWarnings.length" class="issues">
        <li v-for="(i, k) in issues" :key="'v' + k" class="warn">{{ mask(i.text) }}</li>
        <li v-for="(w, k) in aiWarnings" :key="'a' + k" class="ai"><Icon name="sparkles" :size="14" /> {{ mask(w) }}</li>
      </ul>
      <div class="actions">
        <button class="primary" :disabled="!!busy || saved" @click="save">
          <Icon :name="saved ? 'check' : 'upload'" :size="16" /> {{ saved ? 'Saved to database' : 'Save to database' }}
        </button>
        <button :disabled="!labMsg.saved && !labsLoaded" @click="state.step = 1">Continue <Icon name="right" :size="16" /></button>
      </div>
    </template>

    <div class="labbox">
      <h3><Icon name="clock" :size="16" /> Room schedule <span class="pill bad">required</span></h3>
      <p class="muted small">
        Choose the <b>room assignment</b> Excel file. Finding Memo reads every room table (ROOM | TIME | MON...) and learns when each room has a class,
        so it can show the class times and, if you like, cover only those times.
      </p>
      <ImportMode v-if="labCanAdd" v-model="labMode" noun="room schedule" unit="rooms" />
      <div class="actions tight">
        <button @click="labInput?.click()"><Icon name="upload" :size="16" /> {{ state.labs.length ? 'Choose another file' : 'Choose the room schedule' }}</button>
        <input ref="labInput" type="file" hidden accept=".xlsx,.xls" @change="handleLab($event.target.files[0])" />
      </div>
      <p v-if="labBusy" class="notice" role="status"><Icon name="clock" :size="16" /> {{ labBusy }}</p>
      <p v-if="labMsg.error" class="notice err" role="alert"><Icon name="alert" :size="16" /> {{ labMsg.error }}</p>

      <template v-if="state.labs.length">
        <div class="stats">
          <div><b>{{ labNames.size }}</b><span>Rooms</span></div>
          <div><b>{{ state.labs.length }}</b><span>Class times</span></div>
        </div>
        <p v-if="labInfo" class="notice merge-note" role="status">
          <Icon name="info" :size="16" />
          Added to the saved rooms: {{ labInfo.added.length }} new, {{ labInfo.updated.length }} updated, {{ labInfo.kept.length }} kept as they were.
        </p>
        <p v-if="roomsMissing.length" class="warn small">
          <Icon name="alert" :size="14" /> Not in the room file: {{ roomsMissing.join(', ') }}. Their class times will be unknown.
        </p>
        <p v-if="sasWithoutRoom" class="warn small">
          <Icon name="alert" :size="14" /> {{ sasWithoutRoom }} student assistant(s) have no room label in the schedule; the room is chosen by hand for them.
        </p>
        <details v-if="labRooms.length" class="small muted">
          <summary>Rooms found ({{ labRooms.length }})</summary>
          <ul class="issues"><li v-for="r in labRooms" :key="r.sheet + r.lab">{{ r.lab }} <span v-if="r.name">· {{ r.name }}</span> · {{ r.blocks }} classes</li></ul>
        </details>
        <div class="actions tight">
          <button class="primary" :disabled="!!labBusy || labMsg.saved || labsLoaded" @click="saveLab">
            <Icon :name="labMsg.saved || labsLoaded ? 'check' : 'upload'" :size="16" /> {{ labMsg.saved || labsLoaded ? 'Saved' : 'Save room schedule' }}
          </button>
        </div>
      </template>
      <p v-if="model && !labsDone" class="muted small">
        <Icon name="alert" :size="14" /> Save the room schedule before you continue; everyone uses the saved one.
      </p>
    </div>

    <PermanentImport />
  </section>
</template>
