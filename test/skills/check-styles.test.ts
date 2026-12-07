// The style check (.claude/skills/frontend-production/scripts/check-styles.mjs) run on fixture
// folders: each rule fires on its bad case and stays quiet on the good one. The last case runs
// it on the real web/src/styles/, so a contrast regression fails `npm test`.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const CHECK = resolve('.claude/skills/frontend-production/scripts/check-styles.mjs');
const REAL_STYLES = resolve('web/src/styles');

interface Finding {
  rule: string;
  file: string;
  line: number;
  message: string;
}

const LIGHT = { page: '#ffffff', text: '#222222', muted: '#666666', border: '#8a8478' };
const DARK = { page: '#1a1916', text: '#eeeeee', muted: '#b3ada1', border: '#7f796e' };

function tokenBlock(selector: string, colours: Record<string, string>): string {
  const lines = Object.entries(colours).map(([name, value]) => `  --color-${name}: ${value};`);
  return `${selector} {\n${lines.join('\n')}\n}\n`;
}

type Palette = Record<string, string>;

function tokensCss(
  light: Palette = LIGHT,
  dark: Palette = DARK,
  more: { light: Palette; dark: Palette } = { light: {}, dark: {} },
): string {
  return [
    tokenBlock(":root,\n:root[data-theme='light']", light),
    tokenBlock(":root[data-theme='dark']", dark),
    '@media (prefers-contrast: more) {',
    tokenBlock(":root[data-theme='light']", more.light),
    tokenBlock(":root[data-theme='dark']", more.dark),
    '}',
  ].join('\n');
}

const GOOD_PAIRS = {
  pairs: [
    { fg: 'text', bg: 'page', min: 4.5, where: 'body' },
    { fg: 'muted', bg: 'page', min: 4.5, where: 'labels' },
    { fg: 'border', bg: 'page', min: 3, where: 'field edge' },
  ],
  decorative: [],
};

let folder: string;
afterEach(() => rmSync(folder, { recursive: true, force: true }));

function stylesFolder(files: Record<string, string>): string {
  folder = mkdtempSync(join(tmpdir(), 'check-styles-'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
  return folder;
}

function goodFiles(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    'tokens.css': tokensCss(),
    'contrast-pairs.json': JSON.stringify(GOOD_PAIRS),
    'base.css': 'body {\n  color: var(--color-text);\n  font-size: 1rem;\n}\n',
    ...overrides,
  };
}

function check(dir: string): { status: number | null; findings: Finding[] } {
  const run = spawnSync(process.execPath, [CHECK, dir, '--json'], { encoding: 'utf8' });
  return { status: run.status, findings: run.stdout ? (JSON.parse(run.stdout) as Finding[]) : [] };
}

const rules = (findings: Finding[]): string[] => findings.map((finding) => finding.rule);

describe('check-styles: colours and contrast', () => {
  it('passes a token set whose every pair meets its minimum', () => {
    const result = check(stylesFolder(goodFiles()));

    expect(result.findings).toEqual([]);
    expect(result.status).toBe(0);
  });

  it('fails a text pair just under 4.5:1 (no rounding)', () => {
    const files = goodFiles({ 'tokens.css': tokensCss({ ...LIGHT, muted: '#767676' }) }); // 4.54 ok
    const failing = goodFiles({ 'tokens.css': tokensCss({ ...LIGHT, muted: '#787878' }) }); // 4.42

    expect(check(stylesFolder(files)).status).toBe(0);
    rmSync(folder, { recursive: true, force: true });
    const result = check(stylesFolder(failing));

    expect(rules(result.findings)).toEqual(['contrast']);
    expect(result.findings[0]!.message).toContain('muted on page');
    expect(result.status).toBe(1);
  });

  it('fails a non-text pair under 3:1', () => {
    const result = check(
      stylesFolder(goodFiles({ 'tokens.css': tokensCss({ ...LIGHT, border: '#bcbbb5' }) })),
    );

    expect(rules(result.findings)).toEqual(['contrast']);
  });

  it('checks the increased-contrast overrides on top of each theme', () => {
    const more = { light: { muted: '#999999' }, dark: {} };

    const result = check(stylesFolder(goodFiles({ 'tokens.css': tokensCss(LIGHT, DARK, more) })));

    expect(result.findings.map((finding) => finding.message).join()).toContain(
      'light + more contrast',
    );
  });

  it('fails a pair that names an unknown token', () => {
    const pairs = {
      ...GOOD_PAIRS,
      pairs: [...GOOD_PAIRS.pairs, { fg: 'nope', bg: 'page', min: 4.5, where: 'x' }],
    };

    const result = check(stylesFolder(goodFiles({ 'contrast-pairs.json': JSON.stringify(pairs) })));

    expect(rules(result.findings)).toEqual(['unknown-token']);
  });

  it('fails a colour defined in one theme only', () => {
    const result = check(
      stylesFolder(goodFiles({ 'tokens.css': tokensCss(LIGHT, { ...DARK, extra: '#000000' }) })),
    );

    expect(rules(result.findings)).toContain('one-theme-only');
  });

  it('fails a colour that is in no pair and not listed as decorative', () => {
    const light = { ...LIGHT, line: '#e3ded3' };
    const dark = { ...DARK, line: '#34312b' };

    const unlisted = check(stylesFolder(goodFiles({ 'tokens.css': tokensCss(light, dark) })));
    rmSync(folder, { recursive: true, force: true });
    const decorative = { ...GOOD_PAIRS, decorative: [{ token: 'line', reason: 'dividers only' }] };
    const listed = check(
      stylesFolder(
        goodFiles({
          'tokens.css': tokensCss(light, dark),
          'contrast-pairs.json': JSON.stringify(decorative),
        }),
      ),
    );

    expect(rules(unlisted.findings)).toEqual(['unchecked-colour']);
    expect(listed.findings).toEqual([]);
  });
});

describe('check-styles: colour literals outside tokens.css', () => {
  it('fails a hex colour in another stylesheet', () => {
    const result = check(stylesFolder(goodFiles({ 'chat.css': '.x {\n  color: #ff0000;\n}\n' })));

    expect(result.findings).toEqual([
      expect.objectContaining({ rule: 'colour-literal', file: 'chat.css', line: 2 }),
    ]);
  });

  it('fails rgb(), hsl(), oklch() and named colours, but not system colours or currentColor', () => {
    const css = [
      '.a { background: rgb(0 0 0 / 0.5); }',
      '.b { color: hsl(10 20% 30%); }',
      '.c { color: oklch(50% 0.1 120); }',
      '.d { color: white; }',
      '.e { color: CanvasText; border-color: currentColor; background: transparent; }',
      '.f { outline-color: Highlight; }',
    ].join('\n');

    const result = check(stylesFolder(goodFiles({ 'chat.css': css })));

    expect(result.findings.map((finding) => finding.line)).toEqual([1, 2, 3, 4]);
  });

  it('allows a literal with a stated reason', () => {
    const css =
      '.qr {\n  background: #ffffff; /* allow-colour: scanners need dark on white */\n}\n';

    expect(check(stylesFolder(goodFiles({ 'dialog.css': css }))).findings).toEqual([]);
  });
});

describe('check-styles: type and layout rules', () => {
  it('fails italics', () => {
    const result = check(
      stylesFolder(goodFiles({ 'chat.css': '.note {\n  font-style: italic;\n}\n' })),
    );

    expect(rules(result.findings)).toEqual(['italic']);
  });

  it('fails a font size in px, but allows px inside max() (the iOS field rule)', () => {
    const css = '.a {\n  font-size: 15px;\n}\n.b {\n  font-size: max(1rem, 16px);\n}\n';

    const result = check(stylesFolder(goodFiles({ 'chat.css': css })));

    expect(result.findings).toEqual([expect.objectContaining({ rule: 'px-font-size', line: 2 })]);
  });

  it('fails a font size set on the root element', () => {
    const result = check(
      stylesFolder(goodFiles({ 'base.css': 'html {\n  font-size: 1.1rem;\n}\n' })),
    );

    expect(rules(result.findings)).toEqual(['root-font-size']);
  });

  it('fails more than one max-width breakpoint', () => {
    const css =
      '@media (max-width: 45em) {\n  .a { gap: 0; }\n}\n@media (max-width: 30em) {\n  .b { gap: 0; }\n}\n';

    const result = check(stylesFolder(goodFiles({ 'layout.css': css })));

    expect(rules(result.findings)).toEqual(['breakpoints']);
  });
});

describe('check-styles on the real page', () => {
  it('passes web/src/styles/', () => {
    const result = check(REAL_STYLES);

    expect(result.findings).toEqual([]);
    expect(result.status).toBe(0);
  });
});
