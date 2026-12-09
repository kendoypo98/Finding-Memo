// "Availability": when each student assistant is on duty (yellow) or in class (blue), and when each laboratory has a class.
import { mergeIntervals, permanentBlocks, roomOf } from './relieve.js';
import { niceName } from './schedule.js';

const ofType = (sa, day, type) => mergeIntervals(sa.shifts.filter((s) => s.day === day && s.type === type).map(({ start, end }) => ({ start, end })));
const inside = (list, m) => list.some((x) => x.start <= m && m < x.end);

/** One student's duty hours, class hours and permanent rooms on a day. */
export function dayAvailability(sa, day, permanent = []) {
  return { duty: ofType(sa, day, 'duty'), classes: ofType(sa, day, 'class'), permanent: permanentBlocks(permanent, sa.name, day) };
}

/** 'class' (cannot be a reliever), 'duty' (on duty and free) or 'off' (not on duty) at a minute of the day. */
export function statusAt(sa, day, minute) {
  if (inside(ofType(sa, day, 'class'), minute)) return 'class';
  return inside(ofType(sa, day, 'duty'), minute) ? 'duty' : 'off';
}

const ORDER = { duty: 0, class: 1, off: 2 };
const clampPage = (page, pages) => Math.min(Math.max(1, Math.floor(page) || 1), pages);
const matches = (query, ...texts) => {
  const q = String(query || '').trim().toLowerCase();
  return !q || texts.some((t) => String(t || '').toLowerCase().includes(q));
};

function paged(all, page, perPage) {
  const pages = Math.max(1, Math.ceil(all.length / perPage));
  const p = clampPage(page, pages);
  return { rows: all.slice((p - 1) * perPage, p * perPage), total: all.length, page: p, pages };
}

/**
 * Every student with their hours for the day, searched, sorted and cut into pages.
 * sort: 'name' | 'name-desc' | 'status' (on duty first) | 'room'. only: '' | 'duty' | 'class' | 'off' (at that minute).
 */
export function listAvailability({ model, day, minute, query = '', sort = 'name', only = '', page = 1, perPage = 10, permanent = [] }) {
  let rows = (model?.sas || []).map((sa) => ({
    name: sa.name, room: roomOf(sa), status: statusAt(sa, day, minute), ...dayAvailability(sa, day, permanent),
  }));
  rows = rows.filter((r) => matches(query, r.name, niceName(r.name), r.room) && (!only || r.status === only));
  const byName = (a, b) => a.name.localeCompare(b.name);
  const sorters = {
    name: byName,
    'name-desc': (a, b) => byName(b, a),
    status: (a, b) => ORDER[a.status] - ORDER[b.status] || byName(a, b),
    room: (a, b) => String(a.room).localeCompare(String(b.room), undefined, { numeric: true }) || byName(a, b),
  };
  rows.sort(sorters[sort] || byName);
  return paged(rows, page, perPage);
}

/** The laboratories this page is about (the S.A rooms we monitor). "1303 / ABCOMM" is read from the sheet as 1303. */
export const LAB_ROOMS = ['1106', '1107', '1108', '1205', '2206', '2207', '2211', '2301', '2304', '2305', '2306', '2307', '2308', '2309', '2310', '2312', '5301', '1303']
  .map((room) => ({ room, label: room === '1303' ? '1303 / ABCOMM' : room }));

const roomKey = (r) => String(r || '').split('/')[0].trim();

/** Each listed laboratory with its class times on the day and the students whose room it is (sort: 'room' | 'room-desc'). */
export function roomSchedules({ labs, model, day, rooms = LAB_ROOMS, query = '', sort = 'room', page = 1, perPage = 10 }) {
  const sas = model?.sas || [];
  let rows = rooms.map(({ room, label }) => ({
    room,
    label: label || room,
    classes: mergeIntervals((labs || []).filter((l) => roomKey(l.lab) === room && l.day === day).map(({ start, end }) => ({ start, end }))),
    sas: sas.filter((s) => roomKey(roomOf(s)) === room).map((s) => s.name).sort((a, b) => a.localeCompare(b)),
  }));
  rows = rows.filter((r) => matches(query, r.label, ...r.sas.map(niceName)));
  const cmp = (a, b) => a.room.localeCompare(b.room, undefined, { numeric: true });
  rows.sort(sort === 'room-desc' ? (a, b) => cmp(b, a) : cmp);
  return paged(rows, page, perPage);
}
