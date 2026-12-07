import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeSwitch } from './ThemeSwitch';

describe('theme switch', () => {
  it('is one labelled group of three native radios, the choice checked, the hint tied to it', () => {
    // Icons only on screen; each word stays as the option's name and tooltip.
    const html = renderToStaticMarkup(<ThemeSwitch choice="dark" onChange={() => {}} />);

    expect(html).toContain('<legend>Appearance</legend>');
    expect(html.match(/type="radio"/g)).toHaveLength(3);
    expect(html.match(/checked=""/g)).toHaveLength(1);
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="dark"/);
    expect(html).toMatch(/Light.*Dark.*System/s);
    expect(html.match(/<svg /g)).toHaveLength(3);
    expect(html).toContain('title="Light"');
    const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain(`id="${describedBy}"`);
    expect(html).toContain('System follows this device. Saved in this browser only.');
    expect(html).not.toContain('style=');
  });
});
