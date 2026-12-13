import { describe, it, expect } from 'vitest';
import { isNear, findDayHeader } from './parseSheet.js';

describe('isNear (cell colour matching)', () => {
  const YELLOW = [255, 255, 0];
  const BLUE = [0, 112, 192];
  it('accepts the exact colours with or without the alpha prefix', () => {
    expect(isNear('FFFF00', YELLOW)).toBe(true);
    expect(isNear('FFFFFF00', YELLOW)).toBe(true);
    expect(isNear('0070C0', BLUE)).toBe(true);
  });
  it('accepts slightly different shades', () => {
    expect(isNear('FFFF33', YELLOW)).toBe(true);
    expect(isNear('0A74C4', BLUE)).toBe(true);
  });
  it('rejects white, other colours and garbage', () => {
    expect(isNear('FFFFFF', YELLOW)).toBe(false);
    expect(isNear('00B050', BLUE)).toBe(false);
    expect(isNear('', YELLOW)).toBe(false);
    expect(isNear(undefined, YELLOW)).toBe(false);
  });
});

import { cleanRoom } from './parseSheet.js';
describe('findDayHeader', () => {
  it('finds the normal header with M, T, W, TH, F, Sat', () => {
    expect(findDayHeader(['', '', 'M', '', 'T', '', 'W', '', 'TH'])).toEqual({ c0: 2, mondayBlank: false });
  });
  it('still finds a block whose "M" was forgotten in the sheet (room 2310)', () => {
    expect(findDayHeader(['', '', '', '', 'T', '', 'W', '', 'TH', '', 'F', '', 'Sat'])).toEqual({ c0: 2, mondayBlank: true });
  });
  it('ignores rows that are not a day header', () => {
    expect(findDayHeader(['', '', 'GERALD DIEZMO / MICHAEL'])).toBeNull();
    expect(findDayHeader(['', 'x', 'T', '', 'W'])).toBeNull(); // something sits in the Monday columns
  });
});

describe('cleanRoom', () => {
  it('keeps room numbers and names', () => {
    expect(cleanRoom(1106)).toBe('1106');
    expect(cleanRoom(' AB COMM LAB ')).toBe('AB COMM LAB');
  });
  it('drops notes that are not rooms', () => {
    expect(cleanRoom('RELIEVER:')).toBe('');
    expect(cleanRoom('')).toBe('');
    expect(cleanRoom(undefined)).toBe('');
  });
});

import fs from 'node:fs';
import { parseSpreadsheet } from './parseSheet.js';
const SAMPLE = 'samples/1.1-2ND-SEMESTER-SY.-2026-2027.xlsx'; // private file, not in git: the test skips itself without it
describe.skipIf(!fs.existsSync(SAMPLE))('the department sheet with the default settings (first name = left column)', () => {
  it('reads Frankyz from the left column and Samar from the right (room 1106, Monday)', async () => {
    const b = fs.readFileSync(SAMPLE);
    const model = await parseSpreadsheet(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    const mon = (name) => model.sas.find((s) => s.name.includes(name)).shifts.filter((s) => s.day === 'MON').sort((a, b) => a.start - b.start)
      .map((s) => `${s.type} ${s.start / 60}-${s.end / 60}`);
    expect(mon('FRANKYZ')).toEqual(['class 9-12', 'duty 12-22']); // blue 9:00-12:00, yellow 12:00 to 10:00 PM
    expect(mon('SAMAR')).toEqual(['duty 7-13', 'class 13-14', 'duty 14-15', 'class 15-18']);
    expect(model.sas.find((s) => s.name.includes('SAMAR')).shifts[0].note).toBe('1106');
  });
});
