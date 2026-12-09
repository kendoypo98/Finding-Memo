// The permanent reliever schedule names people by first name or nickname ("BEN", "JC"). These helpers match them to
// the real S.A names of the schedule. Only whole-word matches are trusted; everything else is shown for checking.

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9ñ]/g, '');
const wordsOf = (name) => String(name || '').toLowerCase().split(/[^a-z0-9ñ]+/).filter(Boolean);

/**
 * { status, name, options }
 *   exact  the nickname is a whole word of exactly one name
 *   guess  only the start of a word (BEN -> BENEDICT) or the initials (JC -> John Christian): needs a check
 *   many   several names fit: choose one
 *   none   nobody fits
 */
export function matchAlias(alias, names) {
  const t = norm(alias);
  if (!t || t === 'na') return { status: 'none', name: '', options: [] };
  const pick = (list, status) => (list.length === 1 ? { status, name: list[0], options: list } : { status: 'many', name: '', options: list });

  const exact = names.filter((n) => wordsOf(n).includes(t));
  if (exact.length) return pick(exact, 'exact');
  const prefix = t.length >= 3 ? names.filter((n) => wordsOf(n).some((w) => w.startsWith(t))) : [];
  if (prefix.length) return pick(prefix, 'guess');
  const initials = t.length >= 2 && t.length <= 3
    ? names.filter((n) => wordsOf(n).slice(0, t.length).map((w) => w[0]).join('') === t) : [];
  if (initials.length) return pick(initials, 'guess');
  return { status: 'none', name: '', options: [] };
}

/**
 * One row per nickname for the name check. `saved` is what was chosen at an earlier import: { ALIAS: 'FULL NAME' | '' },
 * where '' means "not an S.A of this schedule, ignore". A saved name that is no longer in the schedule is ignored.
 * Returns [{ alias, count, status: 'saved'|'skip'|'exact'|'guess'|'many'|'none', name, options }]
 */
export function resolveAliases(aliases, names, saved = {}) {
  return aliases.map(({ alias, count }) => {
    if (Object.prototype.hasOwnProperty.call(saved, alias)) {
      const v = saved[alias];
      if (v === '') return { alias, count, status: 'skip', name: '', options: [] };
      if (names.includes(v)) return { alias, count, status: 'saved', name: v, options: [v] };
    }
    return { alias, count, ...matchAlias(alias, names) };
  });
}

/** Put the chosen full name on every assignment; assignments of skipped or unchosen nicknames are dropped. */
export function applyAliases(assignments, mapping) {
  const out = [];
  let skipped = 0;
  for (const { alias, ...rest } of assignments) {
    const name = mapping[alias];
    if (name) out.push({ ...rest, name }); else skipped++;
  }
  return { assignments: out, skipped };
}
