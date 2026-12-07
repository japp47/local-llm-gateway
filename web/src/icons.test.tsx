import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ICONS } from './icons';

// The design's whole set (design 3; arrowUp for Send, sun and moon for the icon-only theme
// switch: owner, 2026-12-06). Adding one is a design change.
const DESIGNED = [
  'menu',
  'close',
  'chevronDown',
  'computer',
  'home',
  'globe',
  'stop',
  'sun',
  'moon',
  'arrowUp',
  'arrowDown',
  'pencil',
  'trash',
];

describe('icons', () => {
  it('are exactly the designed set', () => {
    expect(Object.keys(ICONS).sort()).toEqual([...DESIGNED].sort());
  });

  for (const [name, Icon] of Object.entries(ICONS)) {
    it(`${name}: hidden from screen readers, follows the text colour, no style attribute`, () => {
      const html = renderToStaticMarkup(<Icon />);

      expect(html).toMatch(/^<svg /);
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain('focusable="false"');
      expect(html).toContain('stroke="currentColor"');
      expect(html).not.toContain('style=');
      expect(html).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    });
  }
});
