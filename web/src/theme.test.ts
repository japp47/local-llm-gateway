import { describe, expect, it } from 'vitest';
import {
  applyTheme,
  parseChoice,
  readChoice,
  resolveTheme,
  saveChoice,
  THEME_STORAGE_KEY,
} from './theme';

function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

const blockedStorage = {
  getItem: (): string | null => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
  removeItem: () => {
    throw new Error('SecurityError');
  },
};

describe('theme choice', () => {
  it('reads light and dark; anything else is System', () => {
    expect(parseChoice('light')).toBe('light');
    expect(parseChoice('dark')).toBe('dark');
    for (const other of [null, '', 'system', 'Dark', 'nonsense'])
      expect(parseChoice(other)).toBe('system');
  });

  it('System follows the device; Light and Dark ignore it', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('saves Light and Dark, and System removes the key', () => {
    const storage = memoryStorage();

    saveChoice(storage, 'dark');
    expect(storage.items.get(THEME_STORAGE_KEY)).toBe('dark');
    expect(readChoice(storage)).toBe('dark');

    saveChoice(storage, 'system');
    expect(storage.items.has(THEME_STORAGE_KEY)).toBe(false);
    expect(readChoice(storage)).toBe('system');
  });

  it('applies the resolved theme to the page as data-theme', () => {
    const attributes = new Map<string, string>();
    const root = {
      setAttribute: (name: string, value: string) => void attributes.set(name, value),
    };

    applyTheme(root, 'system', true);
    expect(attributes.get('data-theme')).toBe('dark');
    applyTheme(root, 'light', true);
    expect(attributes.get('data-theme')).toBe('light');
    applyTheme(root, 'dark', false);
    expect(attributes.get('data-theme')).toBe('dark');
  });

  it('blocked storage: reading gives System and saving does not throw', () => {
    expect(readChoice(blockedStorage)).toBe('system');
    expect(() => saveChoice(blockedStorage, 'dark')).not.toThrow();
  });
});
