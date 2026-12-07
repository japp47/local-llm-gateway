// The Light / Dark / System choice for this browser (design 4.4). Mounted once in App, also on
// the signed-out page, so System follows the device live everywhere.
import { useEffect, useState } from 'react';
import { applyTheme, readChoice, saveChoice, type ThemeChoice } from './theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';

// Reached through methods so a browser that blocks storage (window.localStorage itself throws)
// is caught by readChoice / saveChoice like any other storage error.
const browserStorage = {
  getItem: (key: string) => window.localStorage.getItem(key),
  setItem: (key: string, value: string) => window.localStorage.setItem(key, value),
  removeItem: (key: string) => window.localStorage.removeItem(key),
};

export function useTheme(): [ThemeChoice, (next: ThemeChoice) => void] {
  const [choice, setChoice] = useState<ThemeChoice>(() => readChoice(browserStorage));

  useEffect(() => {
    const device = window.matchMedia(DARK_QUERY);
    const apply = () => {
      applyTheme(document.documentElement, choice, device.matches);
    };
    apply();
    if (choice !== 'system') return;
    // System: follow the device when it changes (for example at sunset).
    device.addEventListener('change', apply);
    return () => {
      device.removeEventListener('change', apply);
    };
  }, [choice]);

  const choose = (next: ThemeChoice) => {
    saveChoice(browserStorage, next);
    setChoice(next);
  };
  return [choice, choose];
}
