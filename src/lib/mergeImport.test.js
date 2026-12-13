import { describe, it, expect } from 'vitest';
import { mergeSchedule, mergeLabs, mergePermanent } from './mergeImport.js';

const sa = (name, team, ...shifts) => ({ name, team, shifts: shifts.map(([day, start, end, type = 'duty', note = '']) => ({ day, start, end, type, note })) });
const names = (m) => m.sas.map((s) => s.name);

describe('mergeSchedule (add a part of the schedule to the saved one)', () => {
  const base = { sas: [sa('A', 'A / B', ['MON', 420, 600]), sa('B', 'A / B', ['MON', 420, 600]), sa('C', 'C / D', ['MON', 420, 600]), sa('D', 'C / D', ['MON', 420, 600])] };

  it('adds the people who are new and keeps everyone else', () => {
    const incoming = { sas: [sa('E', 'E / F', ['TUE', 480, 540]), sa('F', 'E / F', ['TUE', 480, 540])] };
    const r = mergeSchedule(base, incoming);
    expect(names(r.model)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(r.added).toEqual(['E', 'F']);
    expect(r.updated).toEqual([]);
    expect(r.kept).toEqual(['A', 'B', 'C', 'D']);
  });

  it('replaces the hours of somebody who is in both (the new file is the newer one)', () => {
    const incoming = { sas: [sa('A', 'A / B', ['WED', 600, 720]), sa('B', 'A / B', ['WED', 600, 720])] };
    const r = mergeSchedule(base, incoming);
    expect(r.model.sas.find((s) => s.name === 'A').shifts).toEqual([{ day: 'WED', start: 600, end: 720, type: 'duty', note: '' }]);
    expect(r.updated).toEqual(['A', 'B']);
    expect(names(r.model)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('matches names without caring about case or extra spaces', () => {
    const incoming = { sas: [sa(' a ', 'A / B', ['WED', 600, 720])] };
    const r = mergeSchedule(base, incoming);
    expect(r.updated).toEqual(['A']);
    expect(names(r.model).filter((n) => n.toLowerCase().trim() === 'a')).toHaveLength(1);
  });

  it('warns about someone kept whose partner changed pair, and leaves them without a stale partner', () => {
    // B stays in the saved file as "A / B", but A is now paired with E
    const incoming = { sas: [sa('A', 'A / E', ['MON', 420, 600]), sa('E', 'A / E', ['MON', 420, 600])] };
    const r = mergeSchedule(base, incoming);
    expect(r.orphans).toEqual(['B']);
    expect(r.model.sas.find((s) => s.name === 'B').team).toBe('B');
    expect(r.model.sas.find((s) => s.name === 'A').team).toBe('A / E');
  });

  it('is just the new file when nothing is saved yet', () => {
    const incoming = { sas: [sa('E', 'E', ['TUE', 480, 540])] };
    const r = mergeSchedule(null, incoming);
    expect(names(r.model)).toEqual(['E']);
    expect(r.added).toEqual(['E']);
  });
});

describe('mergeLabs (add rooms to the saved room schedule)', () => {
  const base = [{ lab: '1106', day: 'MON', start: 420, end: 540 }, { lab: '2309', day: 'MON', start: 420, end: 540 }];
  it('adds a new room and keeps the others', () => {
    const r = mergeLabs(base, [{ lab: '2310', day: 'TUE', start: 480, end: 600 }]);
    expect(r.labs.map((l) => l.lab)).toEqual(['1106', '2309', '2310']);
    expect(r.added).toEqual(['2310']);
    expect(r.kept).toEqual(['1106', '2309']);
  });
  it('replaces every class time of a room that is in the new file', () => {
    const r = mergeLabs(base, [{ lab: '1106', day: 'WED', start: 600, end: 660 }]);
    expect(r.labs.filter((l) => l.lab === '1106')).toEqual([{ lab: '1106', day: 'WED', start: 600, end: 660 }]);
    expect(r.updated).toEqual(['1106']);
    expect(r.labs.some((l) => l.lab === '2309')).toBe(true);
  });
  it('works when nothing is saved', () => {
    expect(mergeLabs([], [{ lab: '2310', day: 'TUE', start: 1, end: 2 }]).added).toEqual(['2310']);
  });
});

describe('mergePermanent (add rooms to the saved permanent schedule)', () => {
  const p = (name, room, day = 'MON', start = 480, end = 540) => ({ name, room, day, start, end });
  const base = [p('A', '1106'), p('B', '1106', 'TUE'), p('C', '2211')];
  it('adds a new room and keeps the others', () => {
    const r = mergePermanent(base, [p('D', '2310')]);
    expect(r.assignments.map((x) => x.room)).toEqual(['1106', '1106', '2211', '2310']);
    expect(r.added).toEqual(['2310']);
  });
  it('replaces all assignments of a room that is in the new file', () => {
    const r = mergePermanent(base, [p('Z', '1106', 'FRI')]);
    expect(r.assignments.filter((x) => x.room === '1106').map((x) => x.name)).toEqual(['Z']);
    expect(r.updated).toEqual(['1106']);
    expect(r.kept).toEqual(['2211']);
  });
});
