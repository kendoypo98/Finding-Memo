import { describe, it, expect } from 'vitest';
import {
  intersect, subtract, mergeIntervals, spareIntervals, findRelievers, needIntervals, roomOf, dutyBlocks, permanentBusy, permanentBlocks, requestBlocks, coverParts, setReliever,
} from './relieve.js';

const H = (h, m = 0) => h * 60 + m;
const duty = (day, s, e, note = '') => ({ day, start: H(s), end: H(e), type: 'duty', note });
const cls = (day, s, e) => ({ day, start: H(s), end: H(e), type: 'class' });
const sa = (name, team, shifts) => ({ name, team, shifts });
const seg = (s, e, name) => ({ start: H(s), end: H(e), name });
const brief = (r) => r.segments.map((x) => ({ start: x.start, end: x.end, name: x.name }));

describe('interval helpers', () => {
  it('merges, intersects and subtracts', () => {
    expect(mergeIntervals([{ start: 5, end: 8 }, { start: 1, end: 3 }, { start: 3, end: 4 }])).toEqual([{ start: 1, end: 4 }, { start: 5, end: 8 }]);
    expect(intersect([{ start: 0, end: 10 }], [{ start: 5, end: 20 }])).toEqual([{ start: 5, end: 10 }]);
    expect(subtract([{ start: 0, end: 10 }], [{ start: 3, end: 5 }])).toEqual([{ start: 0, end: 3 }, { start: 5, end: 10 }]);
  });
});

describe('spareIntervals (who may leave their own room)', () => {
  it('is on duty, not in class, and the partner is also on duty and not in class', () => {
    const a = sa('A', 'A / B', [duty('MON', 7, 19)]);
    const b = sa('B', 'A / B', [duty('MON', 7, 19), cls('MON', 9, 12)]);
    const model = { sas: [a, b] };
    expect(spareIntervals(model, a, 'MON')).toEqual([{ start: H(7), end: H(9) }, { start: H(12), end: H(19) }]);
  });
  it('is never spare while in class (blue)', () => {
    const a = sa('A', 'A / B', [duty('MON', 7, 19), cls('MON', 10, 11)]);
    const b = sa('B', 'A / B', [duty('MON', 7, 19)]);
    expect(spareIntervals({ sas: [a, b] }, a, 'MON')).toEqual([{ start: H(7), end: H(10) }, { start: H(11), end: H(19) }]);
  });
  it('is nothing when the partner is off duty (white) or absent: then they are needed in their own room', () => {
    const a = sa('A', 'A / B', [duty('MON', 7, 19)]);
    const b = sa('B', 'A / B', [duty('MON', 7, 12)]);
    expect(spareIntervals({ sas: [a, b] }, a, 'MON')).toEqual([{ start: H(7), end: H(12) }]);
    expect(spareIntervals({ sas: [a, b] }, a, 'MON', new Set(['B']))).toEqual([]);
  });
  it('is nothing for someone without a partner', () => {
    const a = sa('A', 'A', [duty('MON', 7, 19)]);
    expect(spareIntervals({ sas: [a] }, a, 'MON')).toEqual([]);
  });
});

// Juan (J1 / J2 in room 2309) needs relief 9AM-2PM
const juanRoom = [
  sa('JUAN', 'JUAN / JPARTNER', [duty('MON', 9, 14, '2309')]),
  sa('JPARTNER', 'JUAN / JPARTNER', [duty('MON', 7, 19, '2309'), cls('MON', 9, 14)]),
];
const ask = (model, extra = {}) => findRelievers({ model, who: 'JUAN', day: 'MON', start: H(9), end: H(14), ...extra });
const pair = (n, shiftsA, shiftsB) => [sa(n + '1', `${n}1 / ${n}2`, shiftsA), sa(n + '2', `${n}1 / ${n}2`, shiftsB)];

describe('findRelievers', () => {
  it('uses one person when someone is spare for the whole window', () => {
    const model = { sas: [...juanRoom, ...pair('X', [duty('MON', 7, 19)], [duty('MON', 7, 19)])] };
    const r = ask(model);
    expect(brief(r)).toEqual([seg(9, 14, 'X1')]);
    expect(r.complete).toBe(true);
  });

  it('chains a second person when the first is only spare for part of the window (9-12, then 12-2)', () => {
    const model = {
      sas: [
        ...juanRoom,
        ...pair('A', [duty('MON', 7, 12)], [duty('MON', 7, 19)]), // A1 is spare 7-12 only
        ...pair('B', [duty('MON', 11, 19)], [duty('MON', 7, 19)]), // B1 is spare 11-19
      ],
    };
    const r = ask(model);
    // A1 is the longest from 9:00 (until 12); B1 then covers 12-2
    expect(brief(r)).toEqual([seg(9, 12, 'A1'), seg(12, 14, 'B1')]);
    expect(r.complete).toBe(true);
  });

  it('says nobody is available for a stretch nobody can cover, and keeps going after it', () => {
    const model = {
      sas: [
        ...juanRoom,
        ...pair('A', [duty('MON', 7, 12)], [duty('MON', 7, 19)]),
        ...pair('B', [duty('MON', 13, 19)], [duty('MON', 7, 19)]),
      ],
    };
    const r = ask(model);
    expect(brief(r)).toEqual([seg(9, 12, 'A1'), seg(12, 13, null), seg(13, 14, 'B1')]);
    expect(r.complete).toBe(false);
    expect(r.gaps).toEqual([{ start: H(12), end: H(13) }]);
  });

  it('never suggests someone in class (blue)', () => {
    const model = { sas: [...juanRoom, ...pair('A', [duty('MON', 7, 19), cls('MON', 9, 14)], [duty('MON', 7, 19)])] };
    const r = ask(model);
    expect(brief(r)).toEqual([seg(9, 14, null)]);
  });

  it("does not take a student whose partner is in class, because they are needed in their own room", () => {
    const model = { sas: [...juanRoom, ...pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19), cls('MON', 9, 14)])] };
    expect(brief(ask(model))).toEqual([seg(9, 14, null)]);
  });

  it("never offers the requester's own partner, who is already in that room", () => {
    const model = { sas: [sa('JUAN', 'JUAN / JPARTNER', [duty('MON', 9, 14)]), sa('JPARTNER', 'JUAN / JPARTNER', [duty('MON', 7, 19)])] };
    expect(brief(ask(model))).toEqual([seg(9, 14, null)]);
  });

  it('does not use both students of the same room at the same time', () => {
    const model = {
      sas: [
        ...juanRoom,
        ...pair('A', [duty('MON', 7, 11)], [duty('MON', 7, 19)]), // A1 spare 7-11
      ],
    };
    // A2 is spare 7-11 too (A1 is its partner and on duty). After A1 takes 9-11, A2 must not also be sent out.
    const r = ask(model);
    expect(brief(r).filter((s) => s.name)).toEqual([seg(9, 11, 'A1')]);
    expect(brief(r)[1]).toEqual(seg(11, 14, null));
  });

  it('skips people marked unavailable (leave / absent)', () => {
    const model = { sas: [...juanRoom, ...pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)]), ...pair('B', [duty('MON', 7, 19)], [duty('MON', 7, 19)])] };
    const r = ask(model, { unavailable: new Set(['A1']) });
    expect(r.segments.every((s) => s.name !== 'A1')).toBe(true);
    expect(r.complete).toBe(true);
  });

  it('only asks for cover while the room has a class when need intervals are given', () => {
    const model = { sas: [...juanRoom, ...pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)])] };
    const need = [{ start: H(10), end: H(11) }, { start: H(13), end: H(14) }];
    const r = ask(model, { need });
    expect(brief(r)).toEqual([seg(10, 11, 'A1'), seg(13, 14, 'A1')]);
  });

  it('can list others who could cover a whole segment, for "Change"', () => {
    const model = { sas: [...juanRoom, ...pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)]), ...pair('B', [duty('MON', 7, 19)], [duty('MON', 7, 19)])] };
    const r = ask(model);
    expect(r.segments).toHaveLength(1);
    const { name, options } = r.segments[0];
    const partner = name.endsWith('1') ? name.replace('1', '2') : name.replace('2', '1');
    expect(options).not.toContain(name);
    expect(options).not.toContain(partner); // the chosen person's partner must stay in their room
    expect(options.length).toBe(2); // the two students of the other room
  });

  it('tries somebody else first when asked to avoid a name (Try another)', () => {
    const model = { sas: [...juanRoom, ...pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)]), ...pair('B', [duty('MON', 7, 19)], [duty('MON', 7, 19)])] };
    const first = ask(model).segments[0].name;
    const second = ask(model, { avoid: new Set([first]) }).segments[0].name;
    expect(second).not.toBe(first);
  });

  it('balances the load: the person with fewer minutes already given goes first', () => {
    const model = { sas: [...juanRoom, ...pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)]), ...pair('B', [duty('MON', 7, 19)], [duty('MON', 7, 19)])] };
    const r = ask(model, { load: { A1: 300, A2: 300, B2: 100 } });
    expect(r.segments[0].name).toBe('B1');
  });
});

describe('needIntervals / roomOf / dutyBlocks', () => {
  const labs = [
    { lab: '2309', day: 'MON', start: H(9), end: H(12) },
    { lab: '2309', day: 'MON', start: H(13), end: H(16) },
    { lab: '1106', day: 'MON', start: H(7), end: H(9) },
  ];
  it('cuts the window to the times the room has a class', () => {
    expect(needIntervals({ labs, room: '2309', day: 'MON', start: H(9), end: H(14), onlyWhenClass: true }))
      .toEqual([{ start: H(9), end: H(12) }, { start: H(13), end: H(14) }]);
  });
  it('is the whole window when not limited to class times', () => {
    expect(needIntervals({ labs, room: '2309', day: 'MON', start: H(9), end: H(14), onlyWhenClass: false })).toEqual([{ start: H(9), end: H(14) }]);
  });
  it("finds a student's room from the schedule and their duty blocks that day", () => {
    const s = sa('A', 'A / B', [duty('MON', 7, 9, '2309'), duty('MON', 12, 14, '2309'), duty('TUE', 7, 9, '2309')]);
    expect(roomOf(s)).toBe('2309');
    expect(dutyBlocks(s, 'MON')).toEqual([{ start: H(7), end: H(9) }, { start: H(12), end: H(14) }]);
  });
});

// ---------- permanent relievers: S.A who are committed to a room at fixed times ----------
const perm = (name, day, s, e, room = '1106') => ({ name, day, start: H(s), end: H(e), room });

describe('permanent relievers', () => {
  it('permanentBusy lists the minutes a person is committed on a day, merged', () => {
    const busy = permanentBusy([perm('A1', 'MON', 9, 10), perm('A1', 'MON', 10, 11), perm('A1', 'TUE', 9, 10), perm('B1', 'MON', 9, 10)], 'MON');
    expect(busy('A1')).toEqual([{ start: H(9), end: H(11) }]);
    expect(busy('NOBODY')).toEqual([]);
  });

  it('permanentBlocks lists a person\'s assignments for a day with their rooms, in time order', () => {
    const list = [perm('A1', 'MON', 13, 14, '1106'), perm('A1', 'MON', 9, 10, '2309'), perm('A1', 'TUE', 9, 10, '1107')];
    expect(permanentBlocks(list, 'A1', 'MON')).toEqual([
      { start: H(9), end: H(10), room: '2309' }, { start: H(13), end: H(14), room: '1106' },
    ]);
  });

  it('is not spare while committed to another room', () => {
    const a = sa('A', 'A / B', [duty('MON', 7, 19)]);
    const b = sa('B', 'A / B', [duty('MON', 7, 19)]);
    const busy = permanentBusy([perm('A', 'MON', 9, 11)], 'MON');
    expect(spareIntervals({ sas: [a, b] }, a, 'MON', new Set(), busy)).toEqual([{ start: H(7), end: H(9) }, { start: H(11), end: H(19) }]);
  });

  it('is not spare while the partner is committed elsewhere, because nobody then covers their own room', () => {
    const a = sa('A', 'A / B', [duty('MON', 7, 19)]);
    const b = sa('B', 'A / B', [duty('MON', 7, 19)]);
    const busy = permanentBusy([perm('B', 'MON', 9, 11)], 'MON');
    expect(spareIntervals({ sas: [a, b] }, a, 'MON', new Set(), busy)).toEqual([{ start: H(7), end: H(9) }, { start: H(11), end: H(19) }]);
  });

  it('findRelievers never suggests someone during their permanent assignment', () => {
    const model = { sas: [...juanRoom, ...pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)])] };
    // A1 is committed 9-11, so 9-11 has nobody and A1 only covers from 11 (A2 is also blocked: its partner A1 is away)
    const r = findRelievers({ model, who: 'JUAN', day: 'MON', start: H(9), end: H(14), permanent: [perm('A1', 'MON', 9, 11)] });
    expect(r.segments.map((s) => [s.start, s.end, s.name])).toEqual([[H(9), H(11), null], [H(11), H(14), 'A1']]);
  });

  it('another person is used when the first is committed (the example from the department)', () => {
    const model = { sas: [...juanRoom, ...pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)]), ...pair('B', [duty('MON', 7, 19)], [duty('MON', 7, 19)])] };
    const r = findRelievers({ model, who: 'JUAN', day: 'MON', start: H(9), end: H(14), permanent: [perm('A1', 'MON', 9, 14), perm('A2', 'MON', 9, 14)] });
    expect(r.segments.map((s) => s.name)).toEqual(['B1']);
  });

  it('commitments on another day or for someone else change nothing', () => {
    const model = { sas: [...juanRoom, ...pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)])] };
    const same = findRelievers({ model, who: 'JUAN', day: 'MON', start: H(9), end: H(14) });
    const other = findRelievers({ model, who: 'JUAN', day: 'MON', start: H(9), end: H(14), permanent: [perm('A1', 'TUE', 9, 14), perm('ZZ', 'MON', 9, 14)] });
    expect(other.segments.map((s) => [s.start, s.end, s.name])).toEqual(same.segments.map((s) => [s.start, s.end, s.name]));
  });
});

// ---------- "Cover all duty": every block of one day, solved together ----------
describe('requestBlocks', () => {
  it('lists own duty and permanent assignments for the day, in time order, with their rooms', () => {
    const f = sa('F', 'F / G', [duty('WED', 8, 9, '1106'), duty('WED', 14, 18, '1106'), duty('TUE', 8, 9, '1106')]);
    const model = { sas: [f] };
    const list = [perm('F', 'WED', 8, 9, '2211'), perm('F', 'WED', 15, 16, '2207'), perm('F', 'TUE', 8, 9, '2211'), perm('Z', 'WED', 8, 9, '2211')];
    expect(requestBlocks(model, list, 'F', 'WED').map((b) => [b.kind, b.room, b.start, b.end])).toEqual([
      ['duty', '1106', H(8), H(9)], ['permanent', '2211', H(8), H(9)], ['permanent', '2207', H(15), H(16)], ['duty', '1106', H(14), H(18)],
    ].sort((a, b) => a[2] - b[2] || a[3] - b[3]));
  });
  it('is empty for an unknown person', () => {
    expect(requestBlocks({ sas: [] }, [], 'X', 'MON')).toEqual([]);
  });
});

describe('coverParts', () => {
  const block = (room, s, e) => ({ room, start: H(s), end: H(e) });
  const everyone = (extra = []) => ({ sas: [sa('F', 'F / G', [duty('MON', 7, 19, '1106')]), sa('G', 'F / G', [duty('MON', 7, 19, '1106')]), ...extra] });
  const names = (r, i) => r.parts[i].segments.map((x) => x.name);

  it('never gives one person two rooms at the same time', () => {
    const model = everyone([...pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)]), ...pair('B', [duty('MON', 7, 19)], [duty('MON', 7, 19)])]);
    const r = coverParts({ model, who: 'F', day: 'MON', parts: [block('1106', 8, 9), block('2211', 8, 9)] });
    const [a, b] = [names(r, 0)[0], names(r, 1)[0]];
    expect(a && b).toBeTruthy();
    expect(a).not.toBe(b);
  });

  it('never sends both partners away at the same time', () => {
    const model = everyone(pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)]));
    const r = coverParts({ model, who: 'F', day: 'MON', parts: [block('1106', 8, 9), block('2211', 8, 9)] });
    // only one of A1 / A2 may leave, so the second room has nobody
    expect(r.parts.map((p) => p.segments[0].name).filter(Boolean)).toHaveLength(1);
    expect(r.complete).toBe(false);
    expect(r.gaps).toEqual([expect.objectContaining({ room: expect.any(String), start: H(8), end: H(9) })]);
  });

  it('may reuse the same person for blocks at different times', () => {
    const model = everyone(pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)]));
    const r = coverParts({ model, who: 'F', day: 'MON', parts: [block('1106', 8, 9), block('2211', 15, 16)] });
    expect(names(r, 0)).toEqual(names(r, 1));
    expect(r.complete).toBe(true);
  });

  it('treats a part with no need (no class in the room) as done', () => {
    const model = everyone(pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)]));
    const r = coverParts({ model, who: 'F', day: 'MON', parts: [{ room: '1106', start: H(8), end: H(9), need: [] }, block('2211', 8, 9)] });
    expect(r.parts[0]).toMatchObject({ none: true, complete: true, segments: [] });
    expect(r.complete).toBe(true);
  });

  it('tries another order when the first one leaves a gap that another order avoids', () => {
    // a long block X (8-10) can be covered by A or B; a short block Y (8-9) only by A (B is not free until 9)
    const model = everyone([
      ...pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)]),
      ...pair('B', [duty('MON', 9, 19)], [duty('MON', 9, 19)]),
    ].map((x) => x));
    const r = coverParts({ model, who: 'F', day: 'MON', parts: [block('X', 8, 10), block('Y', 8, 9)] });
    expect(r.gaps.length).toBeLessThanOrEqual(1);
    const total = r.gaps.reduce((t, g) => t + g.end - g.start, 0);
    expect(total).toBeLessThanOrEqual(H(1));
  });

  it('keeps parts in the order they were given', () => {
    const model = everyone(pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)]));
    const r = coverParts({ model, who: 'F', day: 'MON', parts: [block('B', 15, 16), block('A', 8, 9)] });
    expect(r.parts.map((p) => p.room)).toEqual(['B', 'A']);
  });

  it('a "Change" option never conflicts with another block at the same time', () => {
    const model = everyone([...pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)]), ...pair('B', [duty('MON', 7, 19)], [duty('MON', 7, 19)]), ...pair('C', [duty('MON', 7, 19)], [duty('MON', 7, 19)])]);
    const r = coverParts({ model, who: 'F', day: 'MON', parts: [block('1106', 8, 9), block('2211', 8, 9)] });
    const other = names(r, 1)[0];
    expect(r.parts[0].segments[0].options).not.toContain(other);
    expect(r.parts[0].segments[0].options).not.toContain(model.sas.find((x) => x.name === other).team.split(' / ').find((n) => n !== other));
  });

  it('refreshOptions follows a change: the old person becomes available again for the other block', () => {
    const model = everyone([...pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)]), ...pair('B', [duty('MON', 7, 19)], [duty('MON', 7, 19)]), ...pair('C', [duty('MON', 7, 19)], [duty('MON', 7, 19)])]);
    const r = coverParts({ model, who: 'F', day: 'MON', parts: [block('1106', 8, 9), block('2211', 8, 9)] });
    const old = r.parts[0].segments[0].name;
    const pick = r.parts[0].segments[0].options.find((n) => n[0] !== old[0]);
    expect(setReliever(model, r, 0, 0, pick)).toBe(true);
    expect(r.parts[0].segments[0].name).toBe(pick);
    expect(r.parts[1].segments[0].options).not.toContain(pick);
    // the old person may now be picked for the other block, unless that block already uses them or their team
    const used = names(r, 1)[0];
    if (used[0] !== old[0]) expect(r.parts[1].segments[0].options).toContain(old);
  });

  it('setReliever refuses a conflicting person', () => {
    const model = everyone([...pair('A', [duty('MON', 7, 19)], [duty('MON', 7, 19)]), ...pair('B', [duty('MON', 7, 19)], [duty('MON', 7, 19)])]);
    const r = coverParts({ model, who: 'F', day: 'MON', parts: [block('1106', 8, 9), block('2211', 8, 9)] });
    const other = names(r, 1)[0];
    expect(setReliever(model, r, 0, 0, other)).toBe(false);
    expect(names(r, 0)[0]).not.toBe(other);
  });
});
