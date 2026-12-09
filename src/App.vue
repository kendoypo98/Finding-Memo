<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Icon from './components/Icon.vue';
import TimetableMark from './components/TimetableMark.vue';
import Landing from './components/Landing.vue';
import LoginPage from './components/LoginPage.vue';
import ImportStep from './components/ImportStep.vue';
import FindStep from './components/FindStep.vue';
import ResultStep from './components/ResultStep.vue';
import AvailabilityStep from './components/AvailabilityStep.vue';
import SettingsPanel from './components/SettingsPanel.vue';
import ConfirmDialog from './components/ConfirmDialog.vue';
import SceneBackground from './components/SceneBackground.vue';
import { sfx, setSfx } from './lib/sfx.js';
import { state, init, isStaff, triesLeft, logout, setPrefs, loadData, ask, showToast } from './store.js';
import { ROLES } from './lib/auth.js';
import { getPrefix } from './lib/storage.js';
import { niceName, initialsOf } from './lib/schedule.js';

const settingsOpen = ref(false);

// sound effects (Settings > Fun extras): a soft blip when a button is pressed
watch(() => [state.prefs.sfx, state.prefs.sfxVolume], () => setSfx(state.prefs.sfx, state.prefs.sfxVolume), { immediate: true });
const clickSound = (e) => { if (e.target.closest?.('.shell button, .modal button, .confirm button')) sfx.click(); };
onMounted(() => document.addEventListener('click', clickSound));
onBeforeUnmount(() => document.removeEventListener('click', clickSound));
onMounted(init);

// ----- navigation: student assistants only ever see Request; the admin and supervisors also see Import -----
const staff = computed(() => isStaff());
const current = computed(() => {
  const s = state.step ?? (staff.value && !state.model ? 0 : 1);
  if (staff.value && s === 3 && !state.model) return 0;
  return !staff.value && (s === 0 || s === 3) ? 1 : s; // 0 = import, 3 = availability (both staff only), 1 = request form, 2 = result
});
const section = computed(() => (current.value === 0 ? 'import' : current.value === 3 ? 'availability' : 'request'));
const nav = computed(() => [
  { id: 'request', label: 'Request', icon: 'request', group: 'Workspace', dot: section.value !== 'request' && !!state.result },
  ...(staff.value ? [{ id: 'availability', label: 'Availability', icon: 'clock', group: 'Workspace' }, { id: 'import', label: 'Import', icon: 'import', group: 'Manage' }] : []),
]);
function go(id) {
  if (id === 'import') state.step = 0;
  else if (id === 'availability') state.step = 3;
  else if (current.value === 0 || current.value === 3) state.step = state.result ? 2 : 1; // back to where the request was left
}

// the sidebar can shrink to an icon rail; the choice is remembered on this device
const rail = ref(false);
try { rail.value = localStorage.getItem('freever-rail') === '1'; } catch { /* ignore */ }
function toggleRail() {
  rail.value = !rail.value;
  try { localStorage.setItem('freever-rail', rail.value ? '1' : '0'); } catch { /* ignore */ }
}

// "Student assistant · 2 tries left" (admins and supervisors have no limit)
const roleText = computed(() => {
  const role = ROLES[state.profile?.role] || '';
  const left = triesLeft();
  return left === null ? role : `${role} · ${left} ${left === 1 ? 'try' : 'tries'} left`;
});

const logoSrc = `${import.meta.env.BASE_URL}favicon.svg`;

const systemDark = ref(false);
let mq = null;
const onScheme = (e) => { systemDark.value = e.matches; };
onMounted(() => {
  mq = window.matchMedia('(prefers-color-scheme: dark)');
  systemDark.value = mq.matches;
  mq.addEventListener('change', onScheme);
});
onBeforeUnmount(() => mq?.removeEventListener('change', onScheme));
const isDark = computed(() => state.prefs.mode === 'dark' || (state.prefs.mode === 'system' && systemDark.value));

function toggleDark() { state.prefs.mode = isDark.value ? 'light' : 'dark'; }

async function confirmLogout() {
  const ok = await ask({
    title: 'Sign out?', text: 'You will need your username and password to get back in.',
    okLabel: 'Yes, sign out', cancelLabel: 'Stay signed in', icon: 'question',
  });
  if (ok) logout();
}

async function clearSettings() {
  const ok = await ask({
    title: 'Reset your settings?',
    text: 'Colours, text size, background and message wording go back to the defaults on this device. The shared schedule is not affected.',
    okLabel: 'Yes, reset', cancelLabel: 'Keep my settings', danger: true, icon: 'warning',
  });
  if (!ok) return;
  Object.keys(localStorage).filter((k) => k.startsWith(getPrefix())).forEach((k) => localStorage.removeItem(k));
  setPrefs({ use24: state.prefs.use24, fontSize: state.prefs.fontSize });
  settingsOpen.value = false;
  showToast('Settings reset.');
}
</script>

<template>
  <div v-if="state.profile === undefined" class="boot" role="status" aria-label="Loading Finding Memo">
    <TimetableMark />
  </div>

  <div v-else-if="state.initError && !state.profile" class="boot px-6 text-center">
    <div class="card max-w-md">
      <h2>Can't reach Finding Memo right now</h2>
      <p class="muted mt-1">{{ state.initError }} Check your internet connection and try again. Your work is saved on this device.</p>
      <div class="actions"><button class="primary" @click="init"><Icon name="refresh" :size="16" /> Try again</button></div>
    </div>
  </div>

  <Landing v-else-if="!state.profile && state.view === 'landing'" />
  <LoginPage v-else-if="!state.profile" :key="state.view" />

  <div v-else class="shell" :class="{ rail, 'has-tabs': staff }">
    <!-- desktop: the sidebar -->
    <aside class="side" aria-label="Main menu">
      <div class="side-top">
        <div class="brand">
          <img :src="logoSrc" alt="Finding Memo" width="38" height="38" />
          <span class="wordmark">Finding <span>Memo</span></span>
        </div>
        <button class="side-toggle" type="button" :aria-label="rail ? 'Expand the menu' : 'Collapse the menu'" :aria-pressed="rail" @click="toggleRail">
          <Icon name="panel" :size="20" />
        </button>
      </div>

      <nav class="side-nav" aria-label="Sections">
        <template v-for="(n, i) in nav" :key="n.id">
          <p v-if="!i || nav[i - 1].group !== n.group" class="side-group">{{ n.group }}</p>
          <button type="button" class="side-link" :class="{ on: section === n.id }" :data-tip="n.label"
            :aria-current="section === n.id ? 'page' : undefined" @click="go(n.id)">
            <Icon :name="n.icon" :size="22" />
            <span class="side-label">{{ n.label }}</span>
            <i v-if="n.dot" class="side-dot" aria-label="Result ready" />
          </button>
        </template>
      </nav>

      <div class="side-foot">
        <button type="button" class="side-link" data-tip="Settings" @click="settingsOpen = true">
          <Icon name="settings" :size="22" /><span class="side-label">Settings</span>
        </button>
        <button type="button" class="side-link" :data-tip="isDark ? 'Light mode' : 'Dark mode'" @click="toggleDark">
          <Icon :name="isDark ? 'sun' : 'moon'" :size="22" /><span class="side-label">{{ isDark ? 'Light mode' : 'Dark mode' }}</span>
        </button>
        <div class="side-user">
          <span class="avatar" aria-hidden="true">{{ initialsOf(state.profile.name) }}</span>
          <span class="side-label side-who"><b>{{ niceName(state.profile.name) }}</b><small>{{ roleText }}</small></span>
          <button type="button" class="side-out" aria-label="Sign out" data-tip="Sign out" @click="confirmLogout"><Icon name="logout" :size="20" /></button>
        </div>
      </div>
    </aside>

    <div class="content">
      <!-- phones: a slim top bar -->
      <header class="mbar">
        <div class="brand">
          <img :src="logoSrc" alt="" width="32" height="32" />
          <span class="wordmark">Finding <span>Memo</span></span>
        </div>
        <div class="mbar-tools">
          <button class="icon-btn" aria-label="Toggle dark mode" @click="toggleDark"><Icon :name="isDark ? 'sun' : 'moon'" /></button>
          <button class="icon-btn" aria-label="Settings" @click="settingsOpen = true"><Icon name="settings" /></button>
          <button class="icon-btn" aria-label="Sign out" @click="confirmLogout"><Icon name="logout" /></button>
        </div>
      </header>

      <div class="app">
        <main class="grid gap-4">
          <section v-if="state.status.loading" class="card loading-card" role="status" aria-label="Loading the schedule">
            <TimetableMark small />
            <p class="muted">Loading the schedule&hellip;</p>
            <div class="skeleton h-6 w-1/2" /><div class="skeleton h-14 w-full" /><div class="skeleton h-14 w-full" />
          </section>
          <section v-if="state.status.error" class="card">
            <p class="notice err" role="alert"><Icon name="alert" :size="16" /> {{ state.status.error }}</p>
            <div class="actions"><button @click="loadData"><Icon name="refresh" :size="16" /> Try again</button></div>
          </section>
          <section v-if="!state.status.loading && !state.model && !staff && !state.status.error" class="card">
            <h2>No schedule yet</h2>
            <p class="mt-1 text-[var(--muted)]">The admin has not uploaded the S.A schedule yet. Ask them to upload it, then check again.</p>
            <div class="actions"><button @click="loadData"><Icon name="refresh" :size="16" /> Check again</button></div>
          </section>

          <Transition mode="out-in" enter-active-class="transition duration-300 ease-out motion-reduce:transition-none"
            enter-from-class="opacity-0 translate-y-3" leave-active-class="transition duration-150 motion-reduce:transition-none"
            leave-to-class="opacity-0 -translate-y-1">
            <ImportStep v-if="!state.status.loading && current === 0 && staff" key="import" />
            <AvailabilityStep v-else-if="current === 3 && staff && state.model" key="availability" />
            <FindStep v-else-if="current === 1 && state.model" key="find" />
            <ResultStep v-else-if="current === 2 && state.model && state.result" key="result" />
          </Transition>
        </main>

      </div>

      <!-- phones, admin only: Import / Request (students have just one page, so there is nothing to switch) -->
      <nav v-if="staff" class="tabbar" aria-label="Sections">
        <button v-for="n in nav" :key="n.id" type="button" class="tab" :class="{ on: section === n.id }"
          :aria-current="section === n.id ? 'page' : undefined" @click="go(n.id)">
          <Icon :name="n.icon" :size="22" /><span>{{ n.label }}</span>
          <i v-if="n.dot" class="side-dot" aria-label="Result ready" />
        </button>
      </nav>
    </div>

    <SettingsPanel :open="settingsOpen" @close="settingsOpen = false" @clear="clearSettings" />
  </div>

  <SceneBackground />
  <ConfirmDialog />
  <div v-if="state.toast" class="toast" role="status" aria-live="polite">{{ state.toast }}</div>
</template>
