// "Add" imports: a file that holds only a part of the data (a new section, a few rooms) is added to what is saved,
// instead of replacing it. The new file wins for whatever it contains; everything else stays.
// Nothing here talks to the database: the merged result is saved with the same "replace" calls as a normal import.
import { normalizeModel } from './schedule.js';

const nameKey = (n) => String(n || '').trim().replace(/\s+/g, ' ').toLowerCase();

/** S.A are matched by name. People in the new file replace their saved hours; the others are kept. */
export function mergeSchedule(base, incoming) {
  const fresh = normalizeModel(incoming).sas;
  const old = base ? normalizeModel(base).sas : [];
  const incomingKeys = new Set(fresh.map((s) => nameKey(s.name)));
  const oldKeys = new Set(old.map((s) => nameKey(s.name)));

  let sas = [...old.map((s) => (incomingKeys.has(nameKey(s.name)) ? fresh.find((f) => nameKey(f.name) === nameKey(s.name)) : s)),
    ...fresh.filter((s) => !oldKeys.has(nameKey(s.name)))];

  // a kept person whose pair no longer exists as written (their partner now has another partner) is left without a stale partner
  const orphans = [];
  const teamCount = new Map();
  for (const s of sas) if (s.team) teamCount.set(s.team, (teamCount.get(s.team) || 0) + 1);
  sas = sas.map((s) => {
    const wasPair = s.team && s.team.includes('/');
    if (wasPair && !incomingKeys.has(nameKey(s.name)) && teamCount.get(s.team) < 2) {
      orphans.push(s.name);
      return { ...s, team: s.name };
    }
    return s;
  });

  return {
    model: { sas },
    added: fresh.filter((s) => !oldKeys.has(nameKey(s.name))).map((s) => s.name),
    updated: fresh.filter((s) => oldKeys.has(nameKey(s.name))).map((s) => old.find((o) => nameKey(o.name) === nameKey(s.name)).name),
    kept: old.filter((s) => !incomingKeys.has(nameKey(s.name))).map((s) => s.name),
    orphans,
  };
}

/** Rooms are matched by their number: a room in the new file replaces all of its saved class times. */
export function mergeLabs(base, incoming) {
  const baseRooms = [...new Set((base || []).map((l) => l.lab))];
  const newRooms = [...new Set((incoming || []).map((l) => l.lab))];
  const labs = [...(base || []).filter((l) => !newRooms.includes(l.lab)), ...incoming];
  return {
    labs,
    added: newRooms.filter((r) => !baseRooms.includes(r)),
    updated: newRooms.filter((r) => baseRooms.includes(r)),
    kept: baseRooms.filter((r) => !newRooms.includes(r)),
  };
}

/** Permanent assignments are matched by room: a room in the new file replaces all of its saved assignments. */
export function mergePermanent(base, incoming) {
  const baseRooms = [...new Set((base || []).map((p) => p.room))];
  const newRooms = [...new Set((incoming || []).map((p) => p.room))];
  return {
    assignments: [...(base || []).filter((p) => !newRooms.includes(p.room)), ...incoming],
    added: newRooms.filter((r) => !baseRooms.includes(r)),
    updated: newRooms.filter((r) => baseRooms.includes(r)),
    kept: baseRooms.filter((r) => !newRooms.includes(r)),
  };
}
