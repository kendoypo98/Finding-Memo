<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import Icon from './Icon.vue';
import Combobox from './Combobox.vue';
import { PRESETS, SCENES, imageToDataUrl } from '../theme.js';
import { sfx } from '../lib/sfx.js';
import { niceName } from '../lib/schedule.js';
import { DEFAULT_PASSWORD, ROLES, addTries, changeName, changePassword, changeUsername, createAccount, isValidUsername, listAccounts, resetPasswordFor, setUsername } from '../lib/auth.js';
import { state, resetSettings, isAdmin, ask, showToast } from '../store.js';

// Settings is a popup: it fades in over the page (and slides up from the bottom on a phone).
const props = defineProps({ open: Boolean });
const emit = defineEmits(['close', 'clear']);
const prefs = state.prefs; // setPrefs() updates this object in place, so it stays valid after a reset
const panel = ref(null);
const imageError = ref('');
const tab = ref('appearance');
const TABS = computed(() => [
  { id: 'appearance', label: 'Appearance', icon: 'sliders' },
  { id: 'account', label: 'Account', icon: 'user' },
  ...(isAdmin() ? [{ id: 'people', label: 'Accounts', icon: 'users' }] : []),
]);
function tabKey(e) {
  const list = TABS.value;
  const i = list.findIndex((t) => t.id === tab.value);
  const n = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? i - 1 : null;
  if (n === null) return;
  e.preventDefault();
  tab.value = list[(n + list.length) % list.length].id;
  nextTick(() => e.currentTarget.parentElement.querySelector('[aria-selected="true"]')?.focus());
}

// behave like a real dialog: focus moves in, Tab stays inside, Esc closes, focus goes back to the button that opened it
let opener = null;
const focusables = () => [...panel.value.querySelectorAll('button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')].filter((el) => !el.disabled && el.offsetParent !== null);
function onKey(e) {
  if (e.key === 'Escape') { emit('close'); return; }
  if (e.key !== 'Tab') return;
  const f = focusables();
  if (!f.length) return;
  if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
  else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
}
watch(() => props.open, async (open) => {
  if (open) {
    opener = document.activeElement;
    await nextTick();
    panel.value?.querySelector('[role="tab"][aria-selected="true"]')?.focus();
  } else { opener?.focus?.(); opener = null; }
});

// ----- your account: name and password -----
const newName = ref('');
const nameMsg = ref({ ok: false, text: '' });
const nameBusy = ref(false);
watch(() => props.open, (open) => { if (open) { newName.value = state.profile?.name || ''; nameMsg.value = { ok: false, text: '' }; } });
const nameChanged = computed(() => newName.value.trim().replace(/\s+/g, ' ') !== (state.profile?.name || '') && newName.value.trim().length >= 3);
async function saveName() {
  nameBusy.value = true;
  try {
    state.profile.name = await changeName(newName.value);
    newName.value = state.profile.name;
    nameMsg.value = { ok: true, text: 'Name changed.' };
  } catch (e) { nameMsg.value = { ok: false, text: e.message }; }
  finally { nameBusy.value = false; }
}

const newUsername = ref('');
const usernameMsg = ref({ ok: false, text: '' });
const usernameBusy = ref(false);
watch(() => props.open, (open) => { if (open) { newUsername.value = state.profile?.username || ''; usernameMsg.value = { ok: false, text: '' }; } });
const usernameChanged = computed(() => newUsername.value.trim() !== (state.profile?.username || '') && isValidUsername(newUsername.value));
async function saveUsername() {
  usernameBusy.value = true;
  try {
    state.profile.username = await changeUsername(newUsername.value);
    newUsername.value = state.profile.username;
    usernameMsg.value = { ok: true, text: 'Username changed. Use it the next time you sign in.' };
  } catch (e) { usernameMsg.value = { ok: false, text: e.message }; }
  finally { usernameBusy.value = false; }
}

const pw = ref('');
const pwMsg = ref({ ok: false, text: '' });
async function savePassword() {
  try { await changePassword(pw.value); pw.value = ''; pwMsg.value = { ok: true, text: 'Password changed.' }; }
  catch (e) { pwMsg.value = { ok: false, text: e.message }; }
}

// ----- accounts (admin only) -----
const ROLE_CHOICES = [['sa', 'Student assistant'], ['supervisor', 'Supervisor']];
const form = ref({ role: 'sa', username: '', name: '' });
const createMsg = ref({ ok: false, text: '' });
const creating = ref(false);
// a supervisor needs only a username (it is also their display name); a student assistant also needs the full name
const formReady = computed(() => isValidUsername(form.value.username) && (form.value.role === 'supervisor' || form.value.name.trim().length >= 3));
const people = ref([]);
const peopleError = ref('');
const loadingPeople = ref(false);
const addBy = ref({}); // account id -> number of tries about to be added (5 by default)
const editing = ref(null); // the account whose username is being edited
const editName = ref('');
const editMsg = ref('');
function startEdit(p) { editing.value = p.id; editName.value = p.username; editMsg.value = ''; }
async function saveEdit(p) {
  try { p.username = await setUsername(p.id, editName.value); editing.value = null; showToast('Username changed.'); }
  catch (e) { editMsg.value = e.message; }
}
const nameOptions = computed(() => (state.model ? state.model.sas.map((s) => ({ value: s.name, label: niceName(s.name) })).sort((a, b) => a.label.localeCompare(b.label)) : []));
const TRY_FEE = 5; // pesos per try, collected by the admin

async function loadPeople() {
  loadingPeople.value = true; peopleError.value = '';
  try { people.value = await listAccounts(); }
  catch (e) { peopleError.value = e.message; }
  finally { loadingPeople.value = false; }
}
watch([() => props.open, tab], ([open, t]) => { if (open && t === 'people') loadPeople(); });

async function submitAccount() {
  creating.value = true; createMsg.value = { ok: false, text: '' };
  try {
    const made = await createAccount(form.value);
    form.value = { role: form.value.role, username: '', name: '' };
    await ask({
      title: 'Account created',
      text: `${niceName(made.name)} can now log in as ${ROLES[made.role].toLowerCase()} with their username and the temporary password ${DEFAULT_PASSWORD}. Ask them to change it in Settings.`,
      okLabel: 'Done', cancelLabel: '', icon: 'success',
    });
    loadPeople();
  } catch (e) { createMsg.value = { ok: false, text: e.message }; }
  finally { creating.value = false; }
}

const amount = (p) => Math.max(1, Math.min(200, Math.floor(Number(addBy.value[p.id] ?? 5)) || 1));
async function giveTries(p) {
  const n = amount(p);
  const ok = await ask({
    title: `Add ${n} ${n === 1 ? 'try' : 'tries'}?`,
    text: `${niceName(p.name)} pays ₱${n * TRY_FEE} (₱${TRY_FEE} each). Add them only after you have received the payment.`,
    okLabel: `Yes, add ${n}`, cancelLabel: 'Not yet', icon: 'question',
  });
  if (!ok) return;
  try {
    p.tries = await addTries(p.id, n);
    showToast(`Added ${n} for ${niceName(p.name).split(' ')[0]}. Collect ₱${n * TRY_FEE}.`);
  } catch (e) { showToast(e.message); }
}

const target = ref('');
const resetMsg = ref({ ok: false, text: '' });
async function resetStudent() {
  try {
    await resetPasswordFor(target.value);
    resetMsg.value = { ok: true, text: `Done. Their password is now ${DEFAULT_PASSWORD}. Ask them to change it in Settings.` };
    target.value = '';
  } catch (e) { resetMsg.value = { ok: false, text: e.message }; }
}

async function onImage(e) {
  const f = e.target.files[0];
  if (!f) return;
  imageError.value = '';
  try {
    const url = await imageToDataUrl(f);
    if (url.length > 900_000) throw new Error('That image is too large to save. Pick a smaller one.');
    state.prefs.bgImage = url;
  } catch (err) { imageError.value = err.message; }
  finally { e.target.value = ''; }
}
function pickPreset(id) { state.prefs.preset = id; state.prefs.useCustomAccent = false; }
function pickAccent(e) { state.prefs.accent = e.target.value; state.prefs.useCustomAccent = true; }
</script>

<template>
  <Transition name="modal">
    <div v-if="open" class="modal-scrim" @mousedown.self="emit('close')">
      <div ref="panel" class="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" @keydown="onKey">
        <header class="modal-head">
          <h2 id="settings-title">Settings</h2>
          <button class="icon-btn" aria-label="Close settings" @click="emit('close')"><Icon name="x" /></button>
        </header>

        <nav class="modal-tabs" role="tablist" aria-label="Settings sections">
          <button v-for="t in TABS" :key="t.id" :id="`tab-${t.id}`" type="button" role="tab" class="modal-tab"
            :class="{ on: tab === t.id }" :aria-selected="tab === t.id" :aria-controls="`pane-${t.id}`"
            :tabindex="tab === t.id ? 0 : -1" @click="tab = t.id" @keydown="tabKey">
            <Icon :name="t.icon" :size="16" /> {{ t.label }}
          </button>
        </nav>

        <div class="modal-body">
          <!-- Appearance -->
          <div v-show="tab === 'appearance'" id="pane-appearance" role="tabpanel" aria-labelledby="tab-appearance" class="pane">
            <div class="field">
              <span class="field-label">Mode</span>
              <div class="seggroup">
                <button v-for="m in [['system', 'sliders', 'Auto'], ['light', 'sun', 'Light'], ['dark', 'moon', 'Dark']]" :key="m[0]" class="seg" type="button"
                  :class="{ on: prefs.mode === m[0] }" :aria-pressed="prefs.mode === m[0]" @click="prefs.mode = m[0]">
                  <Icon :name="m[1]" :size="14" /> {{ m[2] }}
                </button>
              </div>
            </div>

            <div class="field">
              <span class="field-label">Theme color</span>
              <div class="swatches">
                <button v-for="p in PRESETS" :key="p.id" type="button" class="swatch" :aria-pressed="prefs.preset === p.id && !prefs.useCustomAccent" :class="{ on: prefs.preset === p.id && !prefs.useCustomAccent }"
                  :style="{ background: p.accent }" :title="p.name" :aria-label="p.name" @click="pickPreset(p.id)" />
              </div>
              <label class="inline">Custom accent
                <input type="color" :value="prefs.accent" @input="pickAccent" />
              </label>
            </div>

            <div class="field">
              <label class="inline" for="set-size">Text size <input id="set-size" v-model.number="prefs.fontSize" type="range" min="13" max="20" /></label>
              <label class="check"><input v-model="prefs.use24" type="checkbox" /> <span>24-hour time</span></label>
            </div>

            <details class="extras">
              <summary>Fun extras</summary>
              <div class="field">
                <span class="field-label">Animated background</span>
                <div class="scenes" role="group" aria-label="Animated background">
                  <button v-for="s in SCENES" :key="s.id || 'none'" type="button" class="scene-btn" :class="{ on: (prefs.scene || '') === s.id }"
                    :aria-pressed="(prefs.scene || '') === s.id" @click="prefs.scene = s.id">
                    <span aria-hidden="true">{{ s.icon }}</span> {{ s.name }}
                  </button>
                </div>
                <p v-if="prefs.scene" class="muted small">A chosen scene replaces the background image below.</p>
              </div>

              <div class="field">
                <label class="check"><input v-model="prefs.sfx" type="checkbox" /> <span>Sound effects</span></label>
                <template v-if="prefs.sfx">
                  <label class="inline">Volume <input v-model.number="prefs.sfxVolume" type="range" min="0.05" max="1" step="0.05" aria-label="Sound effects volume" /></label>
                  <button type="button" @click="sfx.success()">Test sound</button>
                </template>
                <label class="check"><input v-model="prefs.fun" type="checkbox" /> <span>Game style (chunky buttons and confetti)</span></label>
              </div>

              <div class="field">
                <span class="field-label">Background image</span>
                <input type="file" accept="image/*" aria-label="Choose a background image" @change="onImage" />
                <p v-if="imageError" class="notice err" role="alert"><Icon name="alert" :size="16" /> {{ imageError }}</p>
                <template v-if="prefs.bgImage">
                  <label class="inline">Dim <input v-model.number="prefs.bgDim" type="range" min="0" max="0.9" step="0.05" /></label>
                  <button type="button" @click="prefs.bgImage = ''">Remove image</button>
                </template>
              </div>
            </details>

            <div class="modal-actions">
              <button type="button" @click="resetSettings(); showToast('Appearance reset.')">Reset appearance</button>
              <button type="button" class="danger" @click="emit('clear')"><Icon name="trash" :size="16" /> Reset everything on this device</button>
            </div>
          </div>

          <!-- Your account -->
          <div v-show="tab === 'account'" id="pane-account" role="tabpanel" aria-labelledby="tab-account" class="pane">
            <div class="field me-card">
              <span class="avatar" aria-hidden="true">{{ (state.profile?.name || '?').slice(0, 1) }}</span>
              <div>
                <b>{{ niceName(state.profile?.name || '') }}</b>
                <small class="muted">{{ ROLES[state.profile?.role] || '' }} · Username {{ state.profile?.username }}</small>
              </div>
            </div>

            <form class="field" @submit.prevent="saveName">
              <label for="set-name" class="field-label">Change your name</label>
              <input id="set-name" v-model="newName" type="text" autocomplete="name" />
              <p class="muted small">Write it as it is in the schedule, so Finding Memo can find your duty days.</p>
              <div class="modal-actions inline-actions"><button class="primary" :disabled="!nameChanged || nameBusy">Save name</button></div>
              <p v-if="nameMsg.text" class="notice small" :class="{ err: !nameMsg.ok }" :role="nameMsg.ok ? 'status' : 'alert'">{{ nameMsg.text }}</p>
            </form>

            <form class="field" @submit.prevent="saveUsername">
              <label for="set-username" class="field-label">Change your username</label>
              <input id="set-username" v-model="newUsername" type="text" autocomplete="username" autocapitalize="off" spellcheck="false" />
              <p class="muted small">You sign in with this. Use something that is not your student number.</p>
              <div class="modal-actions inline-actions"><button class="primary" :disabled="!usernameChanged || usernameBusy">Save username</button></div>
              <p v-if="usernameMsg.text" class="notice small" :class="{ err: !usernameMsg.ok }" :role="usernameMsg.ok ? 'status' : 'alert'">{{ usernameMsg.text }}</p>
            </form>

            <form class="field admin-field" @submit.prevent="savePassword">
              <label for="set-pw" class="field-label">Change your password</label>
              <input id="set-pw" v-model="pw" type="password" autocomplete="new-password" minlength="8" placeholder="At least 8 characters" />
              <div class="modal-actions inline-actions"><button class="primary" :disabled="pw.length < 8">Change password</button></div>
              <p v-if="pwMsg.text" class="notice small" :class="{ err: !pwMsg.ok }" :role="pwMsg.ok ? 'status' : 'alert'">{{ pwMsg.text }}</p>
            </form>
          </div>

          <!-- Accounts (admin only) -->
          <div v-if="isAdmin()" v-show="tab === 'people'" id="pane-people" role="tabpanel" aria-labelledby="tab-people" class="pane">
            <form class="field" @submit.prevent="submitAccount">
              <span class="field-label">Create an account</span>
              <div class="seggroup" role="group" aria-label="Role">
                <button v-for="r in ROLE_CHOICES" :key="r[0]" type="button" class="seg" :class="{ on: form.role === r[0] }" :aria-pressed="form.role === r[0]" @click="form.role = r[0]">{{ r[1] }}</button>
              </div>
              <p class="muted small">{{ form.role === 'sa' ? 'Can only send requests. Starts with 3 tries.' : 'Unlimited tries and can import the schedules, but cannot create accounts.' }}</p>
              <label for="new-username" class="sub-label">Username</label>
              <input id="new-username" v-model="form.username" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" />
              <p class="muted small">What they sign in with. Please do not use a student number.</p>
              <template v-if="form.role === 'sa'">
                <label for="new-name" class="sub-label">Full name</label>
                <Combobox id="new-name" v-model="form.name" :options="nameOptions" free placeholder="Choose or type a name" aria-label="Full name" empty-text="Not in the schedule" />
              </template>
              <p class="temp-pw">Temporary password for every new account: <code>{{ DEFAULT_PASSWORD }}</code></p>
              <div class="modal-actions inline-actions"><button class="primary" :disabled="!formReady || creating">{{ creating ? 'Creating…' : 'Create account' }}</button></div>
              <p v-if="createMsg.text" class="notice small err" role="alert">{{ createMsg.text }}</p>
            </form>

            <div class="field admin-field">
              <div class="row between">
                <span class="field-label">People</span>
                <button type="button" class="icon-btn" aria-label="Refresh the list" :disabled="loadingPeople" @click="loadPeople"><Icon name="refresh" :size="16" /></button>
              </div>
              <p v-if="peopleError" class="notice small err" role="alert">{{ peopleError }}</p>
              <p v-else-if="loadingPeople && !people.length" class="muted small">Loading…</p>
              <ul class="people">
                <li v-for="p in people" :key="p.id" class="person-row">
                  <div class="person-main">
                    <b>{{ niceName(p.name) }}</b>
                    <small class="muted">{{ ROLES[p.role] }} · {{ p.username }}</small>
                  </div>
                  <template v-if="p.role === 'sa'">
                    <span class="tries-chip" :class="{ none: p.tries === 0 }">{{ p.tries }} {{ p.tries === 1 ? 'try' : 'tries' }} left</span>
                    <div class="add-tries">
                      <input v-model="addBy[p.id]" type="number" min="1" max="200" inputmode="numeric" :placeholder="'5'" :aria-label="`Tries to add for ${niceName(p.name)}`" />
                      <button type="button" @click="giveTries(p)">Add · ₱{{ amount(p) * TRY_FEE }}</button>
                    </div>
                  </template>
                  <span v-else class="tries-chip unlimited">Unlimited</span>
                  <div class="edit-user">
                    <template v-if="editing === p.id">
                      <input v-model="editName" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" :aria-label="`New username for ${niceName(p.name)}`" @keydown.enter.prevent="saveEdit(p)" />
                      <button type="button" class="primary" @click="saveEdit(p)">Save</button>
                      <button type="button" @click="editing = null">Cancel</button>
                      <p v-if="editMsg" class="notice small err" role="alert">{{ editMsg }}</p>
                    </template>
                    <button v-else type="button" class="link small" @click="startEdit(p)">Change username</button>
                  </div>
                </li>
              </ul>
              <p class="muted small">Each extra try costs ₱{{ TRY_FEE }}. Add them after you have received the payment.</p>
            </div>

            <form class="field admin-field" @submit.prevent="resetStudent">
              <span class="field-label">Help someone who forgot their password</span>
              <label for="set-target" class="sub-label">Username or name</label>
              <input id="set-target" v-model="target" type="text" autocomplete="off" />
              <div class="modal-actions inline-actions"><button class="primary" :disabled="!target.trim()">Reset password to {{ DEFAULT_PASSWORD }}</button></div>
              <p v-if="resetMsg.text" class="notice small" :class="{ err: !resetMsg.ok }" :role="resetMsg.ok ? 'status' : 'alert'">{{ resetMsg.text }}</p>
            </form>
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>
