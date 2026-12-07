import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { closesOnKey, devicesReturnTarget, drawerState, NARROW_QUERY } from './drawer';

describe('phone drawer (design 4.5)', () => {
  it('phone, closed: the list is unreachable (inert), the page is not, no scrim', () => {
    expect(drawerState({ narrow: true, open: false })).toEqual({
      sidebarInert: true,
      mainInert: false,
      showScrim: false,
    });
  });

  it('phone, open: the page behind is inert, the scrim covers it', () => {
    expect(drawerState({ narrow: true, open: true })).toEqual({
      sidebarInert: false,
      mainInert: true,
      showScrim: true,
    });
  });

  it('wide window: the list is always there and nothing is inert, open or not', () => {
    const wide = { sidebarInert: false, mainInert: false, showScrim: false };
    expect(drawerState({ narrow: false, open: false })).toEqual(wide);
    expect(drawerState({ narrow: false, open: true })).toEqual(wide);
  });

  it('closes on Escape only', () => {
    expect(closesOnKey('Escape')).toBe(true);
    for (const key of ['Enter', ' ', 'Tab', 'Esc', 'ArrowLeft'])
      expect(closesOnKey(key)).toBe(false);
  });

  it('uses the same breakpoint as the CSS (check-styles allows only one)', () => {
    const css = readFileSync(new URL('./styles/layout.css', import.meta.url), 'utf8');
    expect(css).toContain(`@media ${NARROW_QUERY}`);
  });
});

describe('Phones & devices dialog: where focus returns', () => {
  it('desktop: to "Phones & devices"; phone: to the menu button (the drawer closed)', () => {
    expect(devicesReturnTarget(false)).toBe('devices');
    expect(devicesReturnTarget(true)).toBe('menu');
  });
});
