import { describe, it, expect } from 'vitest';
import { buildMessage, formatDate, mentionNames } from './message.js';
import { fmtShort } from './schedule.js';

const H = (h, m = 0) => h * 60 + m;

describe('fmtShort', () => {
  it('uses lowercase am/pm and nn for noon', () => {
    expect(fmtShort(H(7))).toBe('7:00am');
    expect(fmtShort(H(12))).toBe('12:00nn');
    expect(fmtShort(H(12, 30))).toBe('12:30pm');
    expect(fmtShort(H(13))).toBe('1:00pm');
    expect(fmtShort(0)).toBe('12:00am');
    expect(fmtShort(H(13, 30), true)).toBe('13:30');
  });
});

describe('buildMessage', () => {
  const segments = [
    { start: H(9), end: H(12), name: 'ANA REYES' },
    { start: H(12), end: H(14), name: null },
  ];
  const args = { me: 'JUAN DELA CRUZ', room: '2309', day: 'MON', date: '2026-10-19', segments, tpl: {}, use24: false, today: '2026-10-19' };

  it('lists each stretch with its reliever and says when nobody is available', () => {
    expect(buildMessage(args)).toBe([
      "@Juan's Temporary Relievers for Today",
      '',
      '(2309)',
      '9:00am - 12:00nn — @Ana',
      '12:00nn - 2:00pm — No available S.A',
    ].join('\n'));
  });
  it('uses the weekday when the date is not today', () => {
    expect(buildMessage({ ...args, today: '2026-10-20' })).toContain('for Monday');
  });
  it('honours a custom title, signature name and closing line', () => {
    const text = buildMessage({ ...args, tpl: { title: 'Relievers of {me} ({day})', signature: 'JD', closing: 'Thank you!' } });
    expect(text.split('\n')[0]).toBe('Relievers of JD (Today)');
    expect(text.endsWith('Thank you!')).toBe(true);
  });
  it('adds a last initial only when two first names collide', () => {
    expect(mentionNames(['ANA REYES', 'ANA LIM', 'JOSE CRUZ'])).toEqual({ 'ANA REYES': 'Ana R.', 'ANA LIM': 'Ana L.', 'JOSE CRUZ': 'Jose' });
  });
  it('groups several blocks under one heading per room, in time order', () => {
    const parts = [
      { room: '1106', segments: [{ start: H(14), end: H(18), name: 'ANA REYES' }] },
      { room: '1106', segments: [{ start: H(8), end: H(9), name: 'JOSE CRUZ' }] },
      { room: '2211', segments: [{ start: H(8), end: H(9), name: null }] },
      { room: '2207', segments: [] },
    ];
    expect(buildMessage({ ...args, segments: undefined, parts })).toBe([
      "@Juan's Temporary Relievers for Today",
      '',
      '(1106)',
      '8:00am - 9:00am — @Jose',
      '2:00pm - 6:00pm — @Ana',
      '',
      '(2211)',
      '8:00am - 9:00am — No available S.A',
    ].join('\n'));
  });
  it('formats ISO dates without time-zone drift', () => {
    expect(formatDate('2026-01-01')).toBe('January 1, 2026');
    expect(formatDate('')).toBe('');
  });
});
