// The Light / Dark / System choice: pure rules, shared by the switch (useTheme) and pinned
// against web/theme-boot.js by theme-boot.test.ts (the boot script cannot import this file).
// The choice stays in this browser; it is never sent to the gateway.

export const THEME_STORAGE_KEY = 'llm-gateway.theme';

export type ThemeChoice = 'light' | 'dark' | 'system';
export type Theme = 'light' | 'dark';

type ThemeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** A stored value: 'light' or 'dark'; anything else (missing, edited, old) means System. */
export function parseChoice(stored: string | null): ThemeChoice {
  return stored === 'light' || stored === 'dark' ? stored : 'system';
}

export function resolveTheme(choice: ThemeChoice, deviceIsDark: boolean): Theme {
  if (choice === 'system') return deviceIsDark ? 'dark' : 'light';
  return choice;
}

/** Sets data-theme on <html>, as web/theme-boot.js does before the first paint. */
export function applyTheme(
  root: Pick<Element, 'setAttribute'>,
  choice: ThemeChoice,
  deviceIsDark: boolean,
): void {
  root.setAttribute('data-theme', resolveTheme(choice, deviceIsDark));
}

export function readChoice(storage: ThemeStorage): ThemeChoice {
  try {
    return parseChoice(storage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system'; // storage blocked (private mode, settings): System, like the boot script
  }
}

/** System is the default, so it removes the key instead of storing a value. */
export function saveChoice(storage: ThemeStorage, choice: ThemeChoice): void {
  try {
    if (choice === 'system') storage.removeItem(THEME_STORAGE_KEY);
    else storage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Storage blocked or full: the choice still applies until the page closes (design 4.4),
    // with no message; after a reload the page follows the device again.
  }
}
