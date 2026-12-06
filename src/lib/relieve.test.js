import { describe, it, expect } from 'vitest';
import {
  intersect, subtract, mergeIntervals, spareIntervals, findRelievers, needIntervals, roomOf, dutyBlocks,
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
