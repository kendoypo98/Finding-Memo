import { supabase } from './supabase.js';
import { normalizeModel } from './schedule.js';

const PAGE = 1000;

/** The shared schedule as the normalized model, or null if none was saved yet. */
export async function loadSchedule() {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('schedule_entries').select('sa_name, team, day, start_min, end_min, type, office')
      .order('id').range(from, from + PAGE - 1);
    if (error) throw new Error('Could not load the schedule: ' + error.message);
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  if (!rows.length) return null;
  const { data: meta } = await supabase.from('schedule_meta').select('uploaded_at, first_is_right').maybeSingle();
  const byName = new Map();
  for (const r of rows) {
    if (!byName.has(r.sa_name)) byName.set(r.sa_name, { name: r.sa_name, team: r.team, shifts: [] });
    byName.get(r.sa_name).shifts.push({ day: r.day, start: r.start_min, end: r.end_min, type: r.type, note: r.office });
  }
  return { model: normalizeModel({ sas: [...byName.values()] }), uploadedAt: meta?.uploaded_at ?? null, firstIsRight: meta?.first_is_right ?? false };
}

/** Admin only (enforced in the database): replace the whole schedule atomically. */
export async function saveSchedule(model, firstIsRight) {
  const entries = model.sas.flatMap((s) =>
    s.shifts.map((x) => ({ sa_name: s.name, team: s.team || '', day: x.day, start_min: x.start, end_min: x.end, type: x.type, office: x.note || '' })));
  const { error } = await supabase.rpc('replace_schedule', { entries, first_is_right: firstIsRight });
  if (error) throw new Error(error.message);
}

/** When each room has a class. Read in pages: the database returns at most 1000 rows at a time. */
export async function loadLabs() {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from('lab_windows').select('lab, day, start_min, end_min').order('id').range(from, from + PAGE - 1);
    if (error) return []; // table missing (migration 002 not run yet): behave as "no lab schedule"
    out.push(...data.map((r) => ({ lab: r.lab, day: r.day, start: r.start_min, end: r.end_min })));
    if (data.length < PAGE) break;
  }
  return out;
}

/** Admin only: replace all laboratory windows. */
export async function saveLabs(labs) {
  const entries = labs.map((l) => ({ lab: l.lab, day: l.day, start_min: l.start, end_min: l.end }));
  const { error } = await supabase.rpc('replace_labs', { entries });
  if (error) throw new Error(error.message);
}

/** The permanent reliever schedule: [{ name, room, day, start, end }] and when it was saved. Empty when it has not been imported yet. */
export async function loadPermanent() {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from('permanent_assignments').select('room, day, start_min, end_min, sa_name').order('id').range(from, from + PAGE - 1);
    if (error) return { assignments: [], uploadedAt: null }; // table missing (migration 008 not run yet): behave as "no permanent schedule"
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  const { data: meta } = await supabase.from('permanent_meta').select('uploaded_at').maybeSingle();
  return {
    assignments: rows.map((r) => ({ name: r.sa_name, room: r.room, day: r.day, start: r.start_min, end: r.end_min })),
    uploadedAt: meta?.uploaded_at ?? null,
  };
}

/** The nicknames matched at an earlier import: { ALIAS: 'FULL NAME' | '' } (admin and supervisors only). */
export async function loadAliases() {
  const { data, error } = await supabase.from('permanent_aliases').select('alias, sa_name');
  if (error) return {};
  return Object.fromEntries(data.map((r) => [r.alias, r.sa_name]));
}

/** Admin or supervisor: replace the whole permanent schedule and remember the nickname choices. */
export async function savePermanent(assignments, aliases) {
  const entries = assignments.map((a) => ({ room: a.room, day: a.day, start_min: a.start, end_min: a.end, sa_name: a.name }));
  const list = Object.entries(aliases).map(([alias, sa_name]) => ({ alias, sa_name }));
  const { error } = await supabase.rpc('replace_permanent', { entries, aliases: list });
  if (error) throw new Error(error.message);
}
