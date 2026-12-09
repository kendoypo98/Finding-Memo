import { describe, it, expect } from 'vitest';
import { matchAlias, resolveAliases, applyAliases } from './permanent.js';

const NAMES = [
  'JAMIR ADJALUDDIN', 'JOHN CHRISTIAN PASTOR', 'MARL BENEDICT LUKBAN', 'ANDREI JHON TESTON', 'KURT ANDREI TRINIDAD',
  'ANGEL ALVAREZ', 'ANGELICA ELLORIN', 'LOUIS ANGELO BORROMEO', 'FRANKYZ AHZEE MALBOG', 'DREW CARLY LOYOLA',
];

describe('matchAlias', () => {
  it('is exact when the nickname is a whole word of exactly one name', () => {
    expect(matchAlias('JAMIR', NAMES)).toMatchObject({ status: 'exact', name: 'JAMIR ADJALUDDIN' });
    expect(matchAlias('carly', NAMES)).toMatchObject({ status: 'exact', name: 'DREW CARLY LOYOLA' });
  });
  it('is only a guess when it is the start of a word (BEN -> BENEDICT), so it is shown for checking', () => {
    expect(matchAlias('BEN', NAMES)).toMatchObject({ status: 'guess', name: 'MARL BENEDICT LUKBAN' });
    expect(matchAlias('FRANK', NAMES)).toMatchObject({ status: 'guess', name: 'FRANKYZ AHZEE MALBOG' });
  });
  it('treats initials as a guess (JC -> John Christian)', () => {
    expect(matchAlias('JC', NAMES)).toMatchObject({ status: 'guess', name: 'JOHN CHRISTIAN PASTOR' });
  });
  it('asks to choose when several names fit', () => {
    const a = matchAlias('ANDREI', NAMES);
    expect(a.status).toBe('many');
    expect(a.options.sort()).toEqual(['ANDREI JHON TESTON', 'KURT ANDREI TRINIDAD']);
    expect(matchAlias('ANGE', NAMES).status).toBe('many');
  });
  it('says so when nobody fits, and never matches "N/A"', () => {
    expect(matchAlias('KONG', NAMES).status).toBe('none');
    expect(matchAlias('N/A', NAMES).status).toBe('none');
  });
});

describe('resolveAliases', () => {
  const aliases = [{ alias: 'JAMIR', count: 3 }, { alias: 'KONG', count: 2 }, { alias: 'BEN', count: 1 }];
  it('uses a name that was saved earlier before guessing', () => {
    const rows = resolveAliases(aliases, NAMES, { KONG: 'DREW CARLY LOYOLA', BEN: '' });
    const by = Object.fromEntries(rows.map((r) => [r.alias, r]));
    expect(by.KONG).toMatchObject({ status: 'saved', name: 'DREW CARLY LOYOLA' });
    expect(by.BEN).toMatchObject({ status: 'skip', name: '' }); // saved as "not an S.A of this schedule"
    expect(by.JAMIR).toMatchObject({ status: 'exact', name: 'JAMIR ADJALUDDIN' });
  });
  it('ignores a saved name that is no longer in the schedule', () => {
    const rows = resolveAliases([{ alias: 'KONG', count: 1 }], NAMES, { KONG: 'SOMEONE WHO LEFT' });
    expect(rows[0].status).toBe('none');
  });
});

describe('applyAliases', () => {
  const assignments = [
    { room: '1106', day: 'WED', start: 780, end: 840, alias: 'JAMIR' },
    { room: '1106', day: 'THU', start: 870, end: 1020, alias: 'KONG' },
  ];
  it('puts the chosen full name on each assignment and drops the skipped ones', () => {
    const out = applyAliases(assignments, { JAMIR: 'JAMIR ADJALUDDIN', KONG: '' });
    expect(out.assignments).toEqual([{ room: '1106', day: 'WED', start: 780, end: 840, name: 'JAMIR ADJALUDDIN' }]);
    expect(out.skipped).toBe(1);
  });
});
