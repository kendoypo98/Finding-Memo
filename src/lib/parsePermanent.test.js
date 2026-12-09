import { describe, it, expect } from 'vitest';
import { parsePermanentGrid, fixTime } from './parsePermanent.js';

const H = (h, m = 0) => h * 60 + m;
// the sheet: several small tables side by side. Each is DAY | TIME | S.A ASSIGNED, headed by the room number.
const row = (...cells) => cells;
const E = '';

describe('fixTime', () => {
  it('turns "12NN" (noon) into something the time reader understands', () => {
    expect(fixTime('11AM-12NN')).toBe('11AM-12PM');
    expect(fixTime('12NN - 1PM')).toBe('12PM - 1PM');
    expect(fixTime('10AM - 12NN')).toBe('10AM - 12PM');
  });
});

describe('parsePermanentGrid', () => {
  const rows = [
    row(E, '1106', E, E, E, E, '2206', E, E),
    row(E, 'DAY', 'TIME ', 'S.A ASSIGNED', E, E, 'DAY', 'TIME', 'S.A ASSIGNED'),
    row(E, 'WEDNESDAY', '1PM-2PM', 'JAMIR', E, E, 'MONDAY', '7PM - 10PM', 'LIZBETH'),
    row(E, 'THURSDAY', '2:30PM-5PM', 'HEREZEL', E, E, E, '11AM - 12NN', 'N/A'),
    row(E, E, E, E, E, E, 'SATURDAY', '10AM-1PM', 'ELIZON'),
    row(E, '1107', E, E, E, E, E, E, E),
    row(E, 'TUESDAY', '1PM-2:30PM', 'JIMMUEL', E, E, E, E, E),
    row(E, E, '3PM - 4PM', 'DIANE', E, E, E, E, E), // a blank day keeps the day above it
  ];
  const out = parsePermanentGrid(rows);

  it('reads each table with its room, day, time and name', () => {
    expect(out.assignments).toContainEqual({ room: '1106', day: 'WED', start: H(13), end: H(14), alias: 'JAMIR' });
    expect(out.assignments).toContainEqual({ room: '1106', day: 'THU', start: H(14, 30), end: H(17), alias: 'HEREZEL' });
    expect(out.assignments).toContainEqual({ room: '2206', day: 'MON', start: H(19), end: H(22), alias: 'LIZBETH' });
    expect(out.assignments).toContainEqual({ room: '2206', day: 'SAT', start: H(10), end: H(13), alias: 'ELIZON' });
  });
  it('keeps the day when the day cell is blank', () => {
    expect(out.assignments).toContainEqual({ room: '1107', day: 'TUE', start: H(15), end: H(16), alias: 'DIANE' });
  });
  it('does not count "N/A" (no permanent reliever then) as an assignment, but counts it', () => {
    expect(out.assignments.some((a) => a.alias === 'N/A')).toBe(false);
    expect(out.noReliever).toBe(1);
  });
  it('lists the rooms found, in order, and names nothing it did not read', () => {
    expect(out.rooms).toEqual(['1106', '2206', '1107']);
    expect(out.assignments).toHaveLength(6);
  });
  it('reads a room written with a second name, such as "1303 / ABCOMM", as 1303', () => {
    const r = parsePermanentGrid([row(E, '1303 / ABCOMM', E, E), row(E, 'MONDAY', '8AM - 9AM', 'KURT')]);
    expect(r.assignments).toEqual([{ room: '1303', day: 'MON', start: H(8), end: H(9), alias: 'KURT' }]);
  });
  it('splits two names in one cell into two assignments', () => {
    const r = parsePermanentGrid([row(E, '1106', E, E), row(E, 'MONDAY', '8AM - 9AM', 'KURT / JAMIR')]);
    expect(r.assignments.map((a) => a.alias)).toEqual(['KURT', 'JAMIR']);
  });
  it('reports a time it cannot read instead of guessing', () => {
    const r = parsePermanentGrid([row(E, '1106', E, E), row(E, 'MONDAY', 'after lunch', 'KURT')]);
    expect(r.assignments).toEqual([]);
    expect(r.unreadable).toHaveLength(1);
  });
  it('finds no tables in an unrelated sheet', () => {
    expect(parsePermanentGrid([row('hello', 'world')]).assignments).toEqual([]);
  });
});
