import { DAY_NAMES, fmtShort, niceName } from './schedule.js';

export const DEFAULT_TEMPLATE = {
  title: "@{me}'s Temporary Relievers for {day}",
  closing: '',
};

export function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Names used in @mentions: first name, plus the last initial when two people would share a first name. */
export function mentionNames(fullNames) {
  const unique = [...new Set(fullNames.filter(Boolean))];
  // initials such as "LJ" stay upper case
  const word = (w) => (w.length <= 2 ? w.toUpperCase() : w);
  const first = (n) => word(niceName(n).split(/\s+/)[0]);
  const count = {};
  unique.forEach((n) => { count[first(n)] = (count[first(n)] || 0) + 1; });
  const out = {};
  unique.forEach((n) => {
    const parts = niceName(n).split(/\s+/);
    out[n] = count[first(n)] > 1 && parts.length > 1 ? `${first(n)} ${parts[parts.length - 1][0]}.` : first(n);
  });
  return out;
}

/**
 * The Messenger post for one request: a title, the room, then "9:00am - 12:00nn — @Name" for each stretch.
 * A stretch nobody can cover says "No available S.A".
 */
export function buildMessage({ me, room, day, date, segments, parts, tpl, use24, today = isoOf(new Date()) }) {
  const t = { ...DEFAULT_TEMPLATE, ...tpl };
  // several blocks ("Cover all duty"): one heading per room, its stretches in time order
  const groups = parts
    ? [...parts.filter((p) => p.segments?.length).reduce((m, p) => m.set(p.room, [...(m.get(p.room) || []), ...p.segments]), new Map())]
      .map(([r, segs]) => ({ room: r, segments: segs.slice().sort((a, b) => a.start - b.start) }))
    : [{ room, segments }];
  const nameOf = mentionNames([me, ...groups.flatMap((g) => g.segments.map((s) => s.name))]);
  const dayWord = date && date === today ? 'Today' : DAY_NAMES[day];
  const lines = [t.title.replace('{me}', t.signature || nameOf[me]).replace('{day}', dayWord)];
  for (const g of groups) {
    lines.push('', `(${g.room})`);
    for (const s of g.segments) {
      lines.push(`${fmtShort(s.start, use24)} - ${fmtShort(s.end, use24)} — ${s.name ? '@' + nameOf[s.name] : 'No available S.A'}`);
    }
  }
  if (t.closing) lines.push('', t.closing);
  return lines.join('\n');
}
