// Shared app state (Vue reactive store) and the actions that change it.
import { reactive, watch } from 'vue';
import { load, save, remove, setUser } from './lib/storage.js';
import { DEFAULT_PREFS, applyTheme } from './theme.js';
import { getProfile, logout as signOut, useTry } from './lib/auth.js';
import { loadSchedule, loadLabs, loadPermanent } from './lib/db.js';
import { configured, supabase } from './lib/supabase.js';
import { DAYS } from './lib/schedule.js';
import { coverParts, requestBlocks, setReliever, needIntervals, roomOf, dutyBlocks } from './lib/relieve.js';
import { sfx } from './lib/sfx.js';

function blankRequest() {
  return { who: '', date: '', room: '', start: 9 * 60, end: 14 * 60, onlyClass: false, blocks: null, picked: null, unavailable: [], avoid: [] };
}

export const state = reactive({
  profile: undefined, // undefined = checking the session, null = logged out
  view: 'landing', // landing | login | register
  darkPre: false, // theme choice before logging in
  prefs: { ...DEFAULT_PREFS },
  model: null,
  uploadedAt: null,
  labs: [], // when each room has a class: [{ lab, day, start, end }]
  permanent: [], // permanent relievers: [{ name, room, day, start, end }]. They are committed to a room then, so never suggested
  permanentAt: null,
  status: { loading: false, error: '' },
  initError: '', // the session check failed for a reason other than being logged out
  toast: '',
  step: null, // null = pick a sensible first step once the schedule is loaded; 0 import, 1 request, 2 result
  req: blankRequest(), // what the person is asking for
  result: null, // { day, parts: [{ room, start, end, segments, gaps, complete, none }], gaps, complete } for that request
  finding: false, // the "finding relievers" animation is playing
});

try { state.darkPre = localStorage.getItem('freever-landing-dark') === '1'; } catch { /* ignore */ }

export const isAdmin = () => state.profile?.role === 'admin'; // creates accounts, adds tries, resets passwords
export const isStaff = () => ['admin', 'supervisor'].includes(state.profile?.role); // imports the schedules, unlimited tries
/** Tries a student assistant has left, or null when the account has no limit. */
export const triesLeft = () => (isStaff() ? null : state.profile?.tries ?? null);

/** Re-read the tries from the database (the admin may have added some since the page was opened). */
export async function refreshTries() {
  if (!state.profile || isStaff()) return;
  try { const p = await getProfile(); if (p) state.profile.tries = p.tries; } catch { /* keep the number we have */ }
}

export function toggleLandingDark() {
  state.darkPre = !state.darkPre;
  try { localStorage.setItem('freever-landing-dark', state.darkPre ? '1' : '0'); } catch { /* ignore */ }
}

let toastTimer = null;
export function showToast(text, ms = 3500) {
  state.toast = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { state.toast = ''; }, ms);
}

/**
 * In-app replacement for confirm(): resolves true / false. Rendered by ConfirmDialog.vue as a centred popup.
 * icon: 'warning' | 'question' | 'danger' | 'success' | 'info'. danger turns the confirm button red.
 */
export const dialog = reactive({ open: false, title: '', text: '', okLabel: 'OK', cancelLabel: 'Cancel', danger: false, icon: 'question', resolve: null });
export function ask({ title, text = '', okLabel = 'OK', cancelLabel = 'Cancel', danger = false, icon = '' }) {
  return new Promise((resolve) => {
    Object.assign(dialog, { open: true, title, text, okLabel, cancelLabel, danger, icon: icon || (danger ? 'warning' : 'question'), resolve });
  });
}
export function answer(ok) {
  const r = dialog.resolve;
  Object.assign(dialog, { open: false, resolve: null });
  r?.(ok);
}

// ----- dates -----
const pad = (n) => String(n).padStart(2, '0');
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** 'YYYY-MM-DD' -> MON..SAT, or null for Sunday / nonsense. */
export function dayOfDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return null;
  const g = new Date(+m[1], +m[2] - 1, +m[3]).getDay(); // 0 = Sunday
  return g === 0 ? null : DAYS[g - 1];
}
const mySa = (name) => state.model?.sas.find((s) => s.name === name) || null;

/** Today, or the next day from today on when the student has duty. */
function firstDutyDate(sa) {
  const d = new Date();
  for (let i = 0; i < 8; i++, d.setDate(d.getDate() + 1)) {
    const day = DAYS[d.getDay() - 1];
    if (day && sa && dutyBlocks(sa, day).length) return isoOf(d);
  }
  return isoOf(new Date());
}

// ----- loading -----
export async function loadData() {
  state.status = { loading: true, error: '' };
  try {
    const r = await loadSchedule();
    if (r) { state.model = r.model; state.uploadedAt = r.uploadedAt; }
    state.status = { loading: false, error: '' };
  } catch (e) {
    state.status = { loading: false, error: e.message };
  }
  try { state.labs = await loadLabs(); } catch { /* the schedule simply has no rooms yet */ }
  try { const p = await loadPermanent(); state.permanent = p.assignments; state.permanentAt = p.uploadedAt; } catch { /* no permanent schedule yet */ }
  restoreFlow();
}

// ----- the request survives a refresh (kept per account in this browser) -----
let restoring = false;
function restoreFlow() {
  const w = load('wizard3', null);
  if (!w || !state.model || state.req.who) return;
  if (!mySa(w.req?.who)) return;
  restoring = true;
  state.req = { ...blankRequest(), ...w.req };
  state.result = w.result?.parts ? w.result : null; // results saved by older versions have no parts
  state.step = state.result ? (w.step ?? 2) : (w.step === 2 ? 1 : w.step ?? null);
  restoring = false;
}
watch(() => [state.req, state.result, state.step], () => {
  if (!state.profile || restoring || !state.req.who) return; // cleared only by resetFlow
  save('wizard3', { req: state.req, result: state.result, step: state.step });
}, { deep: true });

/** Called once a profile is known (after the session check or a login). */
export function enter(profile) {
  state.profile = profile;
  if (!profile) return;
  setUser(profile.id); // scope local prefs to this account
  const saved = load('prefs', {});
  if (saved.v !== 4) { for (const k of ['preset', 'accent', 'useCustomAccent', 'scene', 'sfx', 'sfxVolume', 'fun']) delete saved[k]; } // adopt the modern, quiet defaults once
  setPrefs(saved);
  state.model = null; state.labs = []; state.permanent = []; state.permanentAt = null; state.step = null;
  state.req = blankRequest(); state.result = null;
  loadData();
}

let listening = false;
export async function init() {
  if (!configured) { state.profile = null; return; }
  state.initError = '';
  try {
    enter(await getProfile());
  } catch (e) {
    // could not reach the server: do not pretend the person logged out
    state.initError = e.message || 'Could not reach the server.';
    state.profile = null;
  }
  if (!listening) {
    listening = true;
    supabase.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') { state.profile = null; state.view = 'login'; } });
  }
}

export async function logout() {
  await signOut();
  state.view = 'landing';
  state.profile = null;
}

// theme: before login use the landing choice, afterwards the saved preferences
watch(() => [state.profile, state.darkPre, state.prefs], () => {
  if (state.profile) { applyTheme(state.prefs); save('prefs', state.prefs); }
  else applyTheme({ ...DEFAULT_PREFS, scene: '', mode: state.darkPre ? 'dark' : 'light' }); // the landing and login pages stay plain
}, { deep: true, immediate: true });

// a newly loaded schedule may not contain the previously chosen person any more
watch(() => [state.model, state.req.who], () => {
  if (state.req.who && state.model && !mySa(state.req.who)) resetFlow();
});

// ----- the request -----

/** The window for a day: the first duty block, falling back to 9:00 - 14:00. */
function defaultWindow(sa, day) {
  const first = sa && day ? dutyBlocks(sa, day)[0] : null;
  return first ? { start: first.start, end: first.end } : { start: 9 * 60, end: 14 * 60 };
}

/** Choose who needs a reliever and fill in the rest from the schedule. */
export function chooseWho(name) {
  const sa = mySa(name);
  if (!sa) return;
  const date = firstDutyDate(sa);
  state.req = { ...blankRequest(), who: name, date, room: roomOf(sa), ...defaultWindow(sa, dayOfDate(date)) };
  state.result = null;
}

export function setDate(iso) {
  state.req.date = iso;
  const sa = mySa(state.req.who);
  const day = dayOfDate(iso);
  if (sa && day) Object.assign(state.req, defaultWindow(sa, day));
  state.req.picked = null; // the chosen blocks belong to the old day
  state.result = null;
}

/** Everything about the request that can be wrong, in plain words. Empty when it is fine. */
/** blocks: a list of blocks to cover together (then the room and the times are not needed), or nothing for one room and time. */
export function requestProblem(req = state.req, blocks = null) {
  if (!req.who) return 'Choose who needs a reliever.';
  if (!dayOfDate(req.date)) return 'Choose a date from Monday to Saturday.';
  if (Array.isArray(blocks)) return blocks.length ? '' : 'Choose at least one block.';
  if (!String(req.room || '').trim()) return 'Choose the room.';
  if (req.end <= req.start) return 'The end time must be later than the start time.';
  return '';
}

/** Class times of a room on a day (what the laboratory schedule says), for display. */
export const roomClasses = (room, day) => state.labs.filter((l) => l.lab === room && l.day === day);

/** Every block of the person that day (own duty and permanent rooms): what "Cover all duty" covers. */
export function allBlocks(req = state.req) {
  return requestBlocks(state.model, state.permanent, req.who, dayOfDate(req.date));
}

function compute() {
  const r = state.req;
  const day = dayOfDate(r.date);
  const blocks = r.blocks?.length ? r.blocks : [{ room: String(r.room).trim(), start: r.start, end: r.end }];
  const parts = blocks.map((b) => ({
    ...b, need: needIntervals({ labs: state.labs, room: b.room, day, start: b.start, end: b.end, onlyWhenClass: r.onlyClass }),
  }));
  state.result = coverParts({
    model: state.model, who: r.who, day, parts,
    unavailable: new Set(r.unavailable), avoid: new Set(r.avoid), permanent: state.permanent,
  });
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const FIND_MS = 1500; // long enough to see the timetable being scanned, short enough never to feel slow

/** Find the relievers. The answer is ready at once; the short scan animation is for the person, not the computer. */
export async function runRequest(blocks = null) {
  if (requestProblem(state.req, blocks) || state.finding) return;
  state.req.blocks = blocks?.length ? blocks.map(({ start, end, room, kind }) => ({ start, end, room, kind })) : null;
  state.finding = true;
  try {
    // a student assistant spends one try, counted in the database; admins and supervisors are not limited
    if (!isStaff()) {
      try {
        state.profile.tries = await useTry();
      } catch (e) {
        if (e.message === 'no_tries') { state.profile.tries = 0; showToast('You have no tries left. Ask the admin to add more.'); }
        else if (/use_try/.test(e.message)) showToast('The latest database update has not been run yet. Ask the admin.');
        else showToast('Could not check your tries. Check your connection and try again.');
        return;
      }
    }
    state.req.avoid = []; state.req.unavailable = [];
    compute();
    if (!reducedMotion()) await new Promise((r) => { setTimeout(r, FIND_MS); });
    state.step = 2;
    sfx.ready();
  } finally {
    state.finding = false; // never leave the loader on screen, whatever happens
  }
}

/** "Try another suggestion": try the people who were not chosen first. */
export function tryAnother() {
  const names = state.result.parts.flatMap((p) => p.segments.map((s) => s.name)).filter(Boolean);
  state.req.avoid = [...new Set([...state.req.avoid, ...names])];
  compute();
}

/** The chosen person cannot make it (leave, absent, no answer): suggest someone else. */
export function cantMake(name) {
  state.req.unavailable = [...new Set([...state.req.unavailable, name])];
  compute();
}

/** Pick a different person for one stretch from the people who can cover all of it. */
export function chooseFor(partIndex, segIndex, name) {
  setReliever(state.model, state.result, partIndex, segIndex, name);
}

export function resetFlow() {
  remove('wizard3');
  state.step = isAdmin() ? 0 : 1;
  state.req = blankRequest(); state.result = null;
}

/** Replace the preference values in place so open panels keep a live reference to state.prefs. */
export function setPrefs(next) {
  Object.keys(state.prefs).forEach((k) => { delete state.prefs[k]; });
  Object.assign(state.prefs, { ...DEFAULT_PREFS, ...next });
}

export function resetSettings() {
  setPrefs({});
}
