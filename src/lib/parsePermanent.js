import { normalizeDay, parseRange } from './schedule.js';
import { sheetRows } from './parseSheet.js';

/**
 * The "PERMANENT RELIEVER SCHEDULE" tab: small tables side by side (and stacked), one per room.
 *   1106              <- the room
 *   DAY | TIME | S.A ASSIGNED
 *   WEDNESDAY | 1PM-2PM | JAMIR          <- a blank day means the same day as the row above
 *           | 3PM-4PM | BEN
 * The names are first names or nicknames; they are matched to real S.A names later (see permanent.js).
 * "N/A" means nobody is assigned then.
 */
const ROOM = /^\d{3,4}(-?[A-Za-z])?(\s*\/.*)?$/; // 1106, 2401-A, "1303 / ABCOMM"
const text = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());

/** "11AM-12NN" -> "11AM-12PM": noon is written NN in the sheet. */
export const fixTime = (t) => String(t ?? '').replace(/(\d)\s*NN\b/gi, '$1PM').replace(/\bNOON\b/gi, '12PM').replace(/\s+/g, ' ').trim();

/**
 * Returns { assignments: [{ room, day, start, end, alias }], rooms, noReliever, unreadable }.
 * rows = the sheet as a grid of cells (see sheetRows). Nothing is guessed: a row whose time cannot be read is reported.
 */
export function parsePermanentGrid(rows) {
  const heads = []; // every room label: { row, col, room }
  const roomCols = new Set();
  rows.forEach((row, r) => row.forEach((cell, c) => {
    const t = text(cell);
    if (ROOM.test(t)) { roomCols.add(c); heads.push({ row: r, col: c, room: t.split('/')[0].trim() }); }
  }));

  const assignments = [];
  const unreadable = [];
  let noReliever = 0;
  for (const c of roomCols) {
    let room = '';
    let day = '';
    for (let r = 0; r < rows.length; r++) {
      const a = text(rows[r][c]);
      const b = text(rows[r][c + 1]);
      const n = text(rows[r][c + 2]);
      if (ROOM.test(a)) { room = a.split('/')[0].trim(); day = ''; continue; }
      if (/^(day|date)$/i.test(a) || /^time$/i.test(b)) continue;
      if (!room) continue;
      const d = a ? normalizeDay(a) : null;
      if (d) day = d;
      if (!b && !n) continue;
      const t = parseRange(fixTime(b));
      if (!t || !day) { unreadable.push({ room, row: r + 1, text: [a, b, n].filter(Boolean).join(' | ') }); continue; }
      if (!n) continue;
      if (/^n\s*\/?\s*a$/i.test(n)) { noReliever++; continue; }
      for (const who of n.split(/\s*[/&,+]\s*|\s+and\s+/i).map((x) => x.trim()).filter(Boolean)) {
        assignments.push({ room, day, start: t.start, end: t.end, alias: who.toUpperCase() });
      }
    }
  }

  const rooms = [];
  for (const h of heads.sort((x, y) => x.row - y.row || x.col - y.col)) if (!rooms.includes(h.room)) rooms.push(h.room);
  return { assignments, rooms, noReliever, unreadable };
}

/** Read the permanent reliever tab of the department workbook (.xlsx). Only that tab is read. */
export async function parsePermanentWorkbook(buffer) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(buffer, { type: 'array', raw: true, cellStyles: false });
  const name = wb.SheetNames.find((n) => /permanent/i.test(n));
  if (!name) throw new Error('This file has no "Permanent Reliever" tab. Tabs found: ' + wb.SheetNames.join(', ') + '.');
  return { ...parsePermanentGrid(sheetRows(XLSX, wb.Sheets[name])), sheet: name };
}
