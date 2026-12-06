import { describe, it, expect } from 'vitest';
import { parseLabGrid } from './parseLabSheet.js';

const H = (h, m = 0) => h * 60 + m;
const HEAD = ['ROOM', 'TIME', 'MON', 'TUES', 'WED', 'THURS', 'FRI', 'SAT', 'SUN'];
const row = (room, time, ...days) => [room, time, ...days, ...Array(7 - days.length).fill('')];

// a small room block: 7:00 - 10:00 in half hours
const block = (room, cells) => [
  HEAD,
  row(room, '7:00AM - 7:30AM', ...(cells[0] || [])),
  row('', '7:30AM - 8:00AM', ...(cells[1] || [])),
  row(' COMPUTER LABORATORY', '8:00AM - 8:30AM', ...(cells[2] || [])),
  row('', '8:30AM -9:00AM', ...(cells[3] || [])),
  row('', '12:00PM - 12:30PM', ...(cells[4] || [])),
  row('', '12:30PM - 1:00PM', ...(cells[5] || [])),
];

describe('parseLabGrid', () => {
  it('reads a class that fills a merged block as one time range', () => {
    const rows = block('2309', [['CS 1 (LEC)'], [], [], [], [], []]);
    const merges = [{ s: { r: 1, c: 2 }, e: { r: 4, c: 2 } }]; // MON, 7:00 - 9:00
    const { labs } = parseLabGrid(rows, merges);
    expect(labs).toEqual([{ lab: '2309', day: 'MON', start: H(7), end: H(9) }]);
  });

  it('an unmerged cell is a single half hour', () => {
    const rows = block('2309', [[], [], [], [], ['', '', 'IT 1'], []]);
    expect(parseLabGrid(rows, []).labs).toEqual([{ lab: '2309', day: 'WED', start: H(12), end: H(12, 30) }]);
  });

  it('joins classes that touch, and keeps the days apart', () => {
    const rows = block('2309', [['A', 'B'], ['', ''], [], [], [], []]);
    const merges = [{ s: { r: 1, c: 2 }, e: { r: 2, c: 2 } }]; // MON 7-8; TUE only 7-7:30
    const { labs } = parseLabGrid(rows, merges);
    expect(labs).toEqual([
      { lab: '2309', day: 'MON', start: H(7), end: H(8) },
      { lab: '2309', day: 'TUE', start: H(7), end: H(7, 30) },
    ]);
  });

  it('ignores Sunday and reads several rooms, naming each room', () => {
    const rows = [
      ...block('1106', [['X'], [], [], [], [], []]),
      ...block('1107', [[], ['', '', '', '', '', '', 'SUNDAY CLASS'], [], [], [], []]),
    ];
    const { labs, rooms } = parseLabGrid(rows, []);
    expect(labs.map((l) => l.lab)).toEqual(['1106']);
    expect(rooms.map((r) => r.lab)).toEqual(['1106', '1107']);
    expect(rooms[0].name).toBe('COMPUTER LABORATORY');
    expect(rooms[0].blocks).toBe(1);
  });

  it('reads times such as "4:30PM -5:00PM" written without a space', () => {
    const rows = [HEAD, row('5501', '4:30PM -5:00PM', 'Z')];
    expect(parseLabGrid(rows, []).labs).toEqual([{ lab: '5501', day: 'MON', start: H(16, 30), end: H(17) }]);
  });

  it('says so when no room table is found', () => {
    expect(parseLabGrid([['hello']], []).labs).toEqual([]);
  });
});
