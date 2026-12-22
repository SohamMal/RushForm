import { describe, expect, it } from 'vitest';
import { progress, useCloudProgress } from '../src/platform/progress';

const memory = (seed: Record<string, string> = {}) => {
  const m = new Map(Object.entries(seed));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const GROUPS = [['a', 'b'], ['champ']];

describe('cloud progress', () => {
  it('stays in the browser when the Data module is switched off', () => {
    const off = () => { throw new Error('dataModuleDisabled'); };
    const local = memory({ champ: '1' }), real = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', { value: local, configurable: true });
    useCloudProgress({ getItem: off, setItem: off, removeItem: off }, GROUPS, local);
    expect(progress.getItem('champ')).toBe('1');
    Object.defineProperty(globalThis, 'localStorage', { value: real, configurable: true });
  });
  it('copies the browser save once, then reads and writes the cloud', () => {
    const local = memory({ a: 'career', champ: 'mine' }), cloud = memory({ champ: 'account' });
    useCloudProgress(cloud, GROUPS, local);
    expect(progress.getItem('a')).toBe('career');
    expect(progress.getItem('champ')).toBe('account'); // the account's own save wins
    progress.removeItem('a');
    useCloudProgress(cloud, GROUPS, local);
    expect(progress.getItem('a')).toBeNull(); // deleted stays deleted
    progress.setItem('b', 'new');
    expect(cloud.m.get('b')).toBe('new');
  });
});
