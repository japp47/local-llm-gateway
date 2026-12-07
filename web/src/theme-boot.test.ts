// web/theme-boot.js sets the theme before the first paint and cannot import theme.ts (it is a
// classic script with no imports). This test runs the real file in node:vm against the same
// table as theme.ts, so the two copies of the rule cannot drift apart.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { parseChoice, resolveTheme, THEME_STORAGE_KEY } from './theme';

const BOOT_SOURCE = readFileSync(new URL('../theme-boot.js', import.meta.url), 'utf8');

function runBoot(
  stored: string | null,
  deviceIsDark: boolean,
  storageThrows = false,
): string | undefined {
  const attributes = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => {
      if (storageThrows) throw new Error('SecurityError');
      return key === THEME_STORAGE_KEY ? stored : null;
    },
  };
  const window = {
    localStorage,
    matchMedia: (query: string) => ({
      matches: query === '(prefers-color-scheme: dark)' && deviceIsDark,
    }),
  };
  const document = {
    documentElement: {
      setAttribute: (name: string, value: string) => void attributes.set(name, value),
    },
  };
  runInNewContext(BOOT_SOURCE, { window, document });
  return attributes.get('data-theme');
}

describe('theme boot script', () => {
  const stored = [null, 'light', 'dark', 'system', 'nonsense'];

  for (const value of stored) {
    for (const deviceIsDark of [false, true]) {
      it(`stored ${String(value)}, device ${deviceIsDark ? 'dark' : 'light'}: same as theme.ts`, () => {
        expect(runBoot(value, deviceIsDark)).toBe(resolveTheme(parseChoice(value), deviceIsDark));
      });
    }
  }

  it('blocked storage follows the device (System), like readChoice', () => {
    expect(runBoot('dark', false, true)).toBe('light');
    expect(runBoot('light', true, true)).toBe('dark');
  });

  it('uses the same storage key as theme.ts', () => {
    expect(BOOT_SOURCE).toContain(`'${THEME_STORAGE_KEY}'`);
  });
});
