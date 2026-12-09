// Finding a reliever for one student assistant (S.A) who cannot attend part of their duty.
//
// Two schedules are used:
//   1. the S.A schedule: duty (yellow), class (blue) and white (not working), plus who is partnered with whom;
//   2. the laboratory (room) schedule: when each room has a class.
//
// Rules (from the department):
//   - an S.A in class (blue) can never be a reliever;
//   - the two S.A of a room cover for each other while one is in class. A student may only leave their own room
//     while the partner is on duty and not in class (the two "overlap"); otherwise they are needed there;
//   - the requester's own partner is already in that room, so never counts as a reliever;
//   - the fewest people possible: the person who stays free the longest from the first uncovered minute goes first,
//     then the next person fills the rest. A stretch nobody can cover is reported as "no available S.A".

/** Sorted, non-overlapping, touching intervals joined. */
export function mergeIntervals(list) {
  const sorted = [...list].filter((x) => x.end > x.start).sort((a, b) => a.start - b.start);
  const out = [];
  for (const x of sorted) {
    const last = out[out.length - 1];
    if (last && x.start <= last.end) last.end = Math.max(last.end, x.end);
    else out.push({ start: x.start, end: x.end });
  }
  return out;
}

export function intersect(a, b) {
  const out = [];
  for (const x of a) {
    for (const y of b) {
      const start = Math.max(x.start, y.start);
      const end = Math.min(x.end, y.end);
      if (end > start) out.push({ start, end });
    }
  }
  return mergeIntervals(out);
}

export function subtract(a, b) {
  let rest = mergeIntervals(a);
  for (const y of mergeIntervals(b)) {
    const next = [];
    for (const x of rest) {
      if (y.end <= x.start || y.start >= x.end) { next.push(x); continue; }
      if (y.start > x.start) next.push({ start: x.start, end: y.start });
      if (y.end < x.end) next.push({ start: y.end, end: x.end });
    }
    rest = next;
  }
  return rest;
}

const ofType = (sa, day, type) => mergeIntervals(sa.shifts.filter((s) => s.day === day && s.type === type));

export const partnerOf = (model, sa) => (sa.team ? model.sas.find((x) => x.team === sa.team && x.name !== sa.name) || null : null);

/** On duty (yellow) and not in class (blue). */
export const freeIntervals = (sa, day) => subtract(ofType(sa, day, 'duty'), ofType(sa, day, 'class'));

/**
 * Minutes each person is committed to a room as a PERMANENT reliever on `day`: name -> merged intervals.
 * permanent = [{ name, room, day, start, end }] (the "permanent reliever" schedule). While committed, a person is not free.
 */
export function permanentBusy(permanent, day) {
  const by = new Map();
  for (const p of permanent || []) {
    if (p.day !== day) continue;
    by.set(p.name, [...(by.get(p.name) || []), { start: p.start, end: p.end }]);
  }
  const merged = new Map([...by].map(([name, list]) => [name, mergeIntervals(list)]));
  return (name) => merged.get(name) || [];
}

/** A person's permanent assignments on a day, with their rooms, in time order. */
export function permanentBlocks(permanent, name, day) {
  return (permanent || []).filter((p) => p.name === name && p.day === day)
    .map(({ start, end, room }) => ({ start, end, room })).sort((a, b) => a.start - b.start);
}

/**
 * When can this student leave their own room? Only while they are free AND their partner is free too
 * (both on duty, neither in class), and neither of them is committed to another room as a permanent reliever.
 * Without a partner, or while the partner is absent, nobody else is in the room.
 */
export function spareIntervals(model, sa, day, unavailable = new Set(), busy = () => []) {
  const partner = partnerOf(model, sa);
  if (!partner || unavailable.has(partner.name)) return [];
  const free = (x) => subtract(freeIntervals(x, day), busy(x.name));
  return intersect(free(sa), free(partner));
}

/** The room a student works in, from the schedule (the most common room note), or ''. */
export function roomOf(sa) {
  const count = new Map();
  for (const s of sa.shifts) if (s.note) count.set(s.note, (count.get(s.note) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}

/** Duty blocks of a student on one day (merged). */
export const dutyBlocks = (sa, day) => ofType(sa, day, 'duty');

/** The minutes that need cover: the whole requested window, or only while the room has a class. */
export function needIntervals({ labs, room, day, start, end, onlyWhenClass }) {
  const window = [{ start, end }];
  if (!onlyWhenClass) return window;
  const classes = mergeIntervals((labs || []).filter((l) => l.lab === room && l.day === day));
  return intersect(window, classes);
}

/**
 * Suggest relievers for `who` on `day` between `start` and `end` (minutes).
 *  need        optional list of intervals that really need cover (default: the whole window)
 *  unavailable names who are on leave / absent today: never suggested, and they do not cover for their partner
 *  avoid       names to try last ("Try another")
 *  load        minutes each person has already been given, to share the work fairly
 *  permanent   the permanent reliever schedule: people committed to a room at fixed times are not suggested then
 * Returns { segments: [{ start, end, name|null, options: [names who could cover the whole segment instead] }], gaps, complete }
 */
export function findRelievers({ model, who, day, start, end, need, unavailable = new Set(), avoid = new Set(), load = {}, permanent = [], prefer = new Set() }) {
  const requester = model.sas.find((s) => s.name === who);
  const own = requester ? partnerOf(model, requester) : null;
  const needs = mergeIntervals(need || [{ start, end }]);
  const busy = permanentBusy(permanent, day);

  const cands = model.sas
    .filter((s) => s.name !== who && s.name !== own?.name && !unavailable.has(s.name))
    .map((s) => ({ name: s.name, partner: partnerOf(model, s)?.name || null, spare: spareIntervals(model, s, day, unavailable, busy) }))
    .filter((c) => c.spare.length);

  const taken = new Map(); // name -> intervals already given away (a room is never left empty)
  const given = { ...load };
  const free = (c) => subtract(c.spare, c.partner ? taken.get(c.partner) || [] : []);

  const segments = [];
  for (const n of needs) {
    let t = n.start;
    while (t < n.end) {
      const opts = [];
      for (const c of cands) {
        const run = free(c).find((x) => x.start <= t && x.end > t);
        if (run) opts.push({ c, until: Math.min(run.end, n.end) });
      }
      if (opts.length) {
        opts.sort((a, b) =>
          (avoid.has(a.c.name) ? 1 : 0) - (avoid.has(b.c.name) ? 1 : 0)
          || b.until - a.until
          || ((taken.has(b.c.name) || prefer.has(b.c.name)) ? 1 : 0) - ((taken.has(a.c.name) || prefer.has(a.c.name)) ? 1 : 0) // fewest people: keep using someone already chosen
          || (given[a.c.name] || 0) - (given[b.c.name] || 0)
          || a.c.name.localeCompare(b.c.name));
        const { c, until } = opts[0];
        segments.push({ start: t, end: until, name: c.name });
        taken.set(c.name, mergeIntervals([...(taken.get(c.name) || []), { start: t, end: until }]));
        given[c.name] = (given[c.name] || 0) + (until - t);
        t = until;
      } else {
        const next = cands.flatMap((c) => free(c)).map((x) => x.start).filter((s) => s > t);
        const gapEnd = Math.min(n.end, next.length ? Math.min(...next) : n.end);
        segments.push({ start: t, end: gapEnd, name: null });
        t = gapEnd;
      }
    }
  }

  // join neighbours that are the same person (or the same gap)
  const joined = [];
  for (const s of segments) {
    const last = joined[joined.length - 1];
    if (last && last.name === s.name && last.end === s.start) last.end = s.end;
    else joined.push({ ...s });
  }

  // others who could take a whole segment instead ("Change"), never someone whose partner is out in another segment
  for (const s of joined) {
    s.options = [];
    if (!s.name) continue;
    for (const c of cands) {
      if (c.name === s.name) continue;
      const elsewhere = joined.filter((x) => x !== s && x.name && x.name === c.partner).map((x) => ({ start: x.start, end: x.end }));
      const usedHere = c.partner === s.name; // their partner is the one chosen here
      if (usedHere) continue;
      if (subtract([{ start: s.start, end: s.end }], subtract(c.spare, elsewhere)).length === 0) s.options.push(c.name);
    }
    s.options.sort((a, b) => (given[a] || 0) - (given[b] || 0) || a.localeCompare(b));
  }

  const gaps = joined.filter((s) => !s.name).map(({ start: a, end: b }) => ({ start: a, end: b }));
  return { segments: joined, gaps, complete: gaps.length === 0 && joined.length > 0 };
}

// ---------- "Cover all duty": every block of one day, solved together ----------

/** Every stretch a person must be covered on a day: their own duty and their permanent rooms, in time order. */
export function requestBlocks(model, permanent, who, day) {
  const sa = model.sas.find((s) => s.name === who);
  if (!sa || !day) return [];
  const room = roomOf(sa);
  return [
    ...dutyBlocks(sa, day).map((b) => ({ start: b.start, end: b.end, room, kind: 'duty' })),
    ...permanentBlocks(permanent, who, day).map((b) => ({ ...b, kind: 'permanent' })),
  ].sort((a, b) => a.start - b.start || a.end - b.end);
}

const overlaps = (a, b) => a.start < b.end && b.start < a.end;

/** Can `name` take `seg`? Not if they, or their partner, already cover another room at the same time. */
function clash(model, parts, seg, name) {
  const partner = partnerOf(model, model.sas.find((s) => s.name === name) || {})?.name;
  return parts.some((p) => p.segments.some((g) => g !== seg && g.name && overlaps(g, seg) && (g.name === name || g.name === partner)));
}

/** Everyone who could take the whole stretch if nothing else were asked of them (before other blocks are counted). */
function whoCanTake(model, who, day, seg, unavailable, permanent) {
  const requester = model.sas.find((s) => s.name === who);
  const own = requester ? partnerOf(model, requester) : null;
  const busy = permanentBusy(permanent, day);
  return model.sas
    .filter((s) => s.name !== who && s.name !== own?.name && !unavailable.has(s.name))
    .filter((s) => subtract([{ start: seg.start, end: seg.end }], spareIntervals(model, s, day, unavailable, busy)).length === 0)
    .map((s) => s.name);
}

/** Recompute who may replace whom ("Change"), with every block taken into account. */
export function refreshOptions(model, result) {
  for (const p of result.parts) {
    for (const s of p.segments) {
      if (!s.name) { s.options = []; continue; }
      s.options = (s.pool || []).filter((n) => n !== s.name && !clash(model, result.parts, s, n))
        .sort((a, b) => a.localeCompare(b));
    }
  }
}

/** Put `name` on a stretch if that leaves no clash with any other block. */
export function setReliever(model, result, partIndex, segIndex, name) {
  const s = result.parts[partIndex]?.segments[segIndex];
  if (!s || !s.name || !s.options.includes(name)) return false;
  s.name = name;
  refreshOptions(model, result);
  return true;
}

function solveInOrder({ model, who, day, parts, order, unavailable, avoid, permanent }) {
  const committed = [...permanent];
  const load = {};
  const done = new Array(parts.length);
  for (const i of order) {
    const p = parts[i];
    const need = p.need || [{ start: p.start, end: p.end }];
    const meta = { room: p.room, kind: p.kind, start: p.start, end: p.end };
    if (!need.length) { done[i] = { ...meta, segments: [], gaps: [], complete: true, none: true }; continue; }
    const r = findRelievers({ model, who, day, start: p.start, end: p.end, need, unavailable, avoid, load, permanent: committed, prefer: new Set(Object.keys(load)) });
    for (const s of r.segments) {
      if (!s.name) continue;
      committed.push({ name: s.name, day, start: s.start, end: s.end, room: p.room });
      load[s.name] = (load[s.name] || 0) + (s.end - s.start);
      s.pool = whoCanTake(model, who, day, s, unavailable, permanent);
    }
    done[i] = { ...meta, segments: r.segments, gaps: r.gaps, complete: r.complete, none: false };
  }
  return done;
}

/**
 * Find relievers for several blocks of one day at once. Blocks are solved from the earliest, and each one
 * counts the people already given as busy, so nobody is in two rooms and no pair leaves together.
 * parts: [{ room, start, end, need? }] (need = the minutes that must really be covered).
 */
export function coverParts({ model, who, day, parts, unavailable = new Set(), avoid = new Set(), permanent = [] }) {
  const len = (i) => parts[i].end - parts[i].start;
  const idx = parts.map((_, i) => i);
  // blocks that overlap compete for the same people, so a different order can leave fewer gaps: try a few, keep the best
  const orders = [
    [...idx].sort((a, b) => parts[a].start - parts[b].start || len(b) - len(a) || a - b),
    [...idx].sort((a, b) => len(a) - len(b) || parts[a].start - parts[b].start || a - b),
    [...idx].sort((a, b) => parts[b].start - parts[a].start || len(b) - len(a) || a - b),
    [...idx].sort((a, b) => len(b) - len(a) || parts[a].start - parts[b].start || a - b),
  ];
  const score = (done) => {
    const gap = done.reduce((t, p) => t + p.gaps.reduce((u, g) => u + (g.end - g.start), 0), 0);
    const people = new Set(done.flatMap((p) => p.segments.map((s) => s.name).filter(Boolean))).size;
    return [gap, people];
  };
  let done = null;
  let best = null;
  for (const order of orders) {
    const attempt = solveInOrder({ model, who, day, parts, order, unavailable, avoid, permanent });
    const sc = score(attempt);
    if (!best || sc[0] < best[0] || (sc[0] === best[0] && sc[1] < best[1])) { best = sc; done = attempt; }
    if (sc[0] === 0 && sc[1] <= 1) break;
  }
  const result = {
    day,
    parts: done,
    complete: done.every((p) => p.complete),
    gaps: done.flatMap((p) => p.gaps.map((g) => ({ ...g, room: p.room }))),
  };
  refreshOptions(model, result);
  return result;
}
