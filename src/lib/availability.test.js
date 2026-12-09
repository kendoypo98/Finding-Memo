import { describe, it, expect } from 'vitest';
import { dayAvailability, statusAt, listAvailability, roomSchedules, LAB_ROOMS } from './availability.js';

const H = (h, m = 0) => h * 60 + m;
const duty = (day, s, e, note = '') => ({ day, start: H(s), end: H(e), type: 'duty', note });
const cls = (day, s, e) => ({ day, start: H(s), end: H(e), type: 'class' });
const sa = (name, shifts, team = '') => ({ name, team, shifts });

const juan = sa('JUAN DELA CRUZ', [duty('MON', 7, 14, '2309'), duty('MON', 14, 17, '2309'), cls('MON', 14, 17), duty('TUE', 8, 12, '2309')]);
const ana = sa('ANA REYES', [duty('MON', 9, 12, '1106'), cls('MON', 9, 10)]);
const zed = sa('ZED ABAD', [duty('MON', 7, 9, '1106')]);
const model = { sas: [juan, ana, zed] };

describe('dayAvailability', () => {
  it("lists a student's duty and class hours for a day, merged, in time order", () => {
    expect(dayAvailability(juan, 'MON')).toMatchObject({
      duty: [{ start: H(7), end: H(17) }],
      classes: [{ start: H(14), end: H(17) }],
    });
  });
  it('is empty on a day without shifts', () => {
    expect(dayAvailability(zed, 'WED')).toMatchObject({ duty: [], classes: [] });
  });
  it('lists permanent assignments of that day with their rooms', () => {
    const p = [{ name: 'ZED ABAD', day: 'MON', start: H(8), end: H(9), room: '2211' }, { name: 'ZED ABAD', day: 'TUE', start: H(8), end: H(9), room: '2211' }];
    expect(dayAvailability(zed, 'MON', p).permanent).toEqual([{ start: H(8), end: H(9), room: '2211' }]);
  });
});

describe('statusAt', () => {
  it('is class (blue) when in class, even while on duty', () => {
    expect(statusAt(juan, 'MON', H(15))).toBe('class');
  });
  it('is duty when on duty and not in class', () => {
    expect(statusAt(juan, 'MON', H(10))).toBe('duty');
  });
  it('is off when not on duty', () => {
    expect(statusAt(juan, 'MON', H(18))).toBe('off');
    expect(statusAt(juan, 'WED', H(10))).toBe('off');
  });
  it('treats the end of a block as outside it', () => {
    expect(statusAt(zed, 'MON', H(9))).toBe('off');
    expect(statusAt(zed, 'MON', H(7))).toBe('duty');
  });
});

describe('listAvailability', () => {
  const base = { model, day: 'MON', minute: H(10) };
  it('sorts by name and shows every student', () => {
    const r = listAvailability(base);
    expect(r.rows.map((x) => x.name)).toEqual(['ANA REYES', 'JUAN DELA CRUZ', 'ZED ABAD']);
    expect(r.total).toBe(3);
  });
  it('sorts Z to A', () => {
    expect(listAvailability({ ...base, sort: 'name-desc' }).rows[0].name).toBe('ZED ABAD');
  });
  it('sorts available (duty) first, then class, then off', () => {
    expect(listAvailability({ ...base, sort: 'status' }).rows.map((x) => x.status)).toEqual(['duty', 'duty', 'off']);
    expect(listAvailability({ ...base, minute: H(9, 30), sort: 'status' }).rows.map((x) => x.name)).toEqual(['JUAN DELA CRUZ', 'ANA REYES', 'ZED ABAD']);
  });
  it('searches names (any part, any case) and rooms', () => {
    expect(listAvailability({ ...base, query: 'dela' }).rows.map((x) => x.name)).toEqual(['JUAN DELA CRUZ']);
    expect(listAvailability({ ...base, query: ' reyes ' }).rows.map((x) => x.name)).toEqual(['ANA REYES']);
    expect(listAvailability({ ...base, query: '1106' }).rows.map((x) => x.name)).toEqual(['ANA REYES', 'ZED ABAD']);
    expect(listAvailability({ ...base, query: 'nobody' }).total).toBe(0);
  });
  it('can show only those on duty or only those in class at that time', () => {
    expect(listAvailability({ ...base, minute: H(15), only: 'class' }).rows.map((x) => x.name)).toEqual(['JUAN DELA CRUZ']);
    expect(listAvailability({ ...base, minute: H(8), only: 'duty' }).rows.map((x) => x.name)).toEqual(['JUAN DELA CRUZ', 'ZED ABAD']);
  });
  it('splits into pages and keeps the page number inside the range', () => {
    const many = { sas: Array.from({ length: 23 }, (_, i) => sa('S' + String(i).padStart(2, '0'), [duty('MON', 7, 9)])) };
    const p1 = listAvailability({ model: many, day: 'MON', minute: H(8), perPage: 10 });
    expect(p1).toMatchObject({ page: 1, pages: 3, total: 23 });
    expect(p1.rows).toHaveLength(10);
    const p3 = listAvailability({ model: many, day: 'MON', minute: H(8), perPage: 10, page: 3 });
    expect(p3.rows.map((x) => x.name)).toEqual(['S20', 'S21', 'S22']);
    expect(listAvailability({ model: many, day: 'MON', minute: H(8), perPage: 10, page: 99 }).page).toBe(3);
    expect(listAvailability({ model: many, day: 'MON', minute: H(8), perPage: 10, page: 0 }).page).toBe(1);
  });
  it('includes the permanent assignments of each row', () => {
    const p = [{ name: 'ZED ABAD', day: 'MON', start: H(8), end: H(9), room: '2211' }];
    expect(listAvailability({ ...base, permanent: p }).rows.find((x) => x.name === 'ZED ABAD').permanent).toHaveLength(1);
  });
});

describe('roomSchedules (the listed laboratories only)', () => {
  const labs = [
    { lab: '2309', day: 'MON', start: H(9), end: H(12) },
    { lab: '2309', day: 'MON', start: H(13), end: H(16) },
    { lab: '1106', day: 'MON', start: H(7), end: H(9) },
    { lab: '1106', day: 'TUE', start: H(7), end: H(9) },
    { lab: '1303', day: 'MON', start: H(8), end: H(10) },
    { lab: '2101', day: 'MON', start: H(7), end: H(8) }, // not one of the listed laboratories
  ];
  const rooms = (r) => r.rows.map((x) => x.room);
  it('lists exactly the 18 laboratories, never other rooms from the sheet', () => {
    expect(LAB_ROOMS.map((r) => r.room).sort()).toEqual(['1106', '1107', '1108', '1205', '1303', '2206', '2207', '2211', '2301', '2304', '2305', '2306', '2307', '2308', '2309', '2310', '2312', '5301']);
    const r = roomSchedules({ labs, model, day: 'MON', perPage: 50 });
    expect(r.total).toBe(18);
    expect(rooms(r)).not.toContain('2101');
  });
  it('lists each laboratory with its class times that day and the S.A assigned to it', () => {
    const r = roomSchedules({ labs, model, day: 'MON', perPage: 50 });
    expect(r.rows.find((x) => x.room === '2309').classes).toEqual([{ start: H(9), end: H(12) }, { start: H(13), end: H(16) }]);
    expect(r.rows.find((x) => x.room === '1106').sas).toEqual(['ANA REYES', 'ZED ABAD']);
  });
  it('shows 1303 / ABCOMM as one laboratory', () => {
    const row = roomSchedules({ labs, model, day: 'MON', perPage: 50 }).rows.find((x) => x.room === '1303');
    expect(row.label).toBe('1303 / ABCOMM');
    expect(row.classes).toEqual([{ start: H(8), end: H(10) }]);
  });
  it('keeps a laboratory without any class in the schedule, free all day', () => {
    const row = roomSchedules({ labs, model, day: 'MON', perPage: 50 }).rows.find((x) => x.room === '2207');
    expect(row.classes).toEqual([]);
  });
  it('searches rooms (also the ABCOMM name) and pages them', () => {
    expect(rooms(roomSchedules({ labs, model, day: 'MON', query: '23' }))).toEqual(['2301', '2304', '2305', '2306', '2307', '2308', '2309', '2310', '2312']);
    expect(rooms(roomSchedules({ labs, model, day: 'MON', query: 'abcomm' }))).toEqual(['1303']);
    const r = roomSchedules({ labs, model, day: 'MON', perPage: 10, page: 2 });
    expect(r).toMatchObject({ page: 2, pages: 2, total: 18 });
    expect(r.rows).toHaveLength(8);
  });
  it('can sort by room, descending', () => {
    expect(rooms(roomSchedules({ labs, model, day: 'MON', sort: 'room-desc', perPage: 3 }))).toEqual(['5301', '2312', '2310']);
  });
});
