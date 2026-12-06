import { describe, it, expect } from 'vitest';
import { envValue } from './supabase.js';

describe('envValue (settings pasted into a hosting dashboard)', () => {
  it('leaves a correct value alone', () => {
    expect(envValue('https://abc.supabase.co', 'VITE_SUPABASE_URL')).toBe('https://abc.supabase.co');
  });
  it('removes a pasted "NAME=" prefix, with or without spaces', () => {
    expect(envValue('VITE_SUPABASE_URL=https://abc.supabase.co', 'VITE_SUPABASE_URL')).toBe('https://abc.supabase.co');
    expect(envValue('VITE_AI_FUNCTION = bright-task', 'VITE_AI_FUNCTION')).toBe('bright-task');
  });
  it('removes quotes and stray spaces', () => {
    expect(envValue('  "sb_publishable_xyz"  ', 'VITE_SUPABASE_ANON_KEY')).toBe('sb_publishable_xyz');
    expect(envValue("VITE_SUPABASE_ANON_KEY='k1'", 'VITE_SUPABASE_ANON_KEY')).toBe('k1');
  });
  it('only strips its own name', () => {
    expect(envValue('VITE_OTHER=abc', 'VITE_SUPABASE_URL')).toBe('VITE_OTHER=abc');
  });
  it('turns nothing into an empty value', () => {
    expect(envValue(undefined, 'VITE_SUPABASE_URL')).toBe('');
  });
});
