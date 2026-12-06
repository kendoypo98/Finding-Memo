import { normalizeDay, normalizeLabs, parseRange } from './schedule.js';
import { sheetRows } from './parseSheet.js';

const text = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());

/**
 * The room assignment sheet: one block per room.
 *   ROOM | TIME            | MON | TUES | WED | ...
 *   2309 | 7:00AM - 7:30AM | CS 1 (LEC) ...
 * A class fills one or more half-hour rows (merged cells). Returns when each room HAS A CLASS:
 *   labs  = [{ lab, day, start, end }]   (touching classes joined)
 *   rooms = [{ lab, name, blocks }]       (for the import summary)
 * `merges` are the sheet's merged ranges ({ s: {r,c}, e: {r,c} }).
 */
export function parseLabGrid(rows, merges = []) {
  const found = [];
  const rooms = [];
  for (let h = 0; h < rows.length; h++) {
    if (!/^room$/i.test(text(rows[h][0])) || !/^time$/i.test(text(rows[h][1]))) continue;

    const dayCols = {};
    rows[h].forEach((c, j) => {
      const d = j >= 2 && text(c).length > 1 ? normalizeDay(c) : null;
      if (d && !(d in dayCols)) dayCols[d] = j;
    });

    const times = {}; // row index -> { start, end }
    let last = h;
    for (let r = h + 1; r < rows.length; r++) {
      const t = parseRange(text(rows[r][1]));
      if (!t) break;
      times[r] = t;
      last = r;
    }
    if (last === h) continue;

    const labels = [];
    for (let r = h + 1; r <= last; r++) if (text(rows[r][0])) labels.push(text(rows[r][0]));
    const lab = labels[0] || '';
    const name = labels.slice(1).join(' ');

    let blocks = 0;
    for (let r = h + 1; r <= last; r++) {
      for (const [day, c] of Object.entries(dayCols)) {
        if (!text(rows[r][c])) continue;
        const m = merges.find((x) => x.s.r === r && x.s.c === c);
        const endRow = Math.min(m ? m.e.r : r, last);
        found.push({ lab, day, start: times[r].start, end: times[endRow].end });
        blocks++;
      }
    }
    if (lab) rooms.push({ lab, name, blocks });
  }
  return { labs: normalizeLabs(found.filter((x) => x.lab)), rooms };
}

/**
 * Read the room assignment workbook (.xlsx). Every sheet is scanned; only tables with a ROOM / TIME header count.
 */
export async function parseLabWorkbook(buffer) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(buffer, { type: 'array', raw: true, cellStyles: false });
  const labs = [];
  const rooms = [];
  for (const n of wb.SheetNames) {
    const ws = wb.Sheets[n];
    const parsed = parseLabGrid(sheetRows(XLSX, ws), ws['!merges'] || []);
    labs.push(...parsed.labs);
    rooms.push(...parsed.rooms.map((r) => ({ ...r, sheet: n })));
  }
  return { labs: normalizeLabs(labs), rooms };
}
