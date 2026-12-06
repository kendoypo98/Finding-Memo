import { describe, it, expect } from 'vitest';
import { isValidUsername, USERNAME_RULE } from './auth.js';

describe('isValidUsername', () => {
  it('accepts 3-20 letters, numbers, dots, underscores and dashes', () => {
    for (const u of ['abc', 'maria.santos_01', 'Paul-Sup', 'a1b2c3', 'x'.repeat(20)]) expect(isValidUsername(u)).toBe(true);
  });
  it('rejects anything shorter, longer, or with spaces and symbols', () => {
    for (const u of ['', 'ab', 'x'.repeat(21), 'bad name', 'no!', 'a@b.c', 'juan/dela']) expect(isValidUsername(u)).toBe(false);
  });
  it('ignores spaces around it and does not crash on empty input', () => {
    expect(isValidUsername('  maria_s  ')).toBe(true);
    expect(isValidUsername(undefined)).toBe(false);
  });
  it('has a plain-language rule to show people', () => {
    expect(USERNAME_RULE).toMatch(/3-20/);
  });
});
