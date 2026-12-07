// The built-page check (.claude/skills/frontend-production/scripts/check-built-page.mjs) run on
// fixture folders shaped like dist/web: each rule fires on its bad case and stays quiet on the
// clean build. CI, the `page` gate and pack-smoke run it on the real build.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const CHECK = resolve('.claude/skills/frontend-production/scripts/check-built-page.mjs');
const KB = 1024;
const OFL =
  'Copyright 2017 The Literata Project Authors\n\nSIL OPEN FONT LICENSE Version 1.1 - 26 February 2007\n';

interface Finding {
  rule: string;
  file: string;
  message: string;
}

const BOOT = '<script src="/assets/theme-boot-Ab12.js"></script>';
const PRELOADS = [
  '<link rel="preload" as="font" type="font/woff2" href="/assets/literata-latin-wght-normal-Aa11.woff2" crossorigin>',
  '<link rel="preload" as="font" type="font/woff2" href="/assets/atkinson-hyperlegible-next-latin-wght-normal-Bb22.woff2" crossorigin>',
];
const APP_SCRIPT = '<script type="module" crossorigin src="/assets/index-Cc33.js"></script>';
const STYLESHEET = '<link rel="stylesheet" crossorigin href="/assets/index-Dd44.css">';

function page(head: string[]): string {
  return [
    '<!doctype html>',
    '<html lang="en">',
    '  <head>',
    '    <meta charset="utf-8" />',
    ...head.map((line) => `    ${line}`),
    '    <link rel="icon" href="data:," />',
    '    <title>Assistant</title>',
    '  </head>',
    '  <body>',
    '    <div id="root"></div>',
    '  </body>',
    '</html>',
    '',
  ].join('\n');
}

const CSS = [
  "@font-face{font-family:'Literata Variable';src:url(/assets/literata-latin-wght-normal-Aa11.woff2) format('woff2-variations')}",
  "@font-face{font-family:'Atkinson Hyperlegible Next Variable';src:url(/assets/atkinson-hyperlegible-next-latin-wght-normal-Bb22.woff2) format('woff2-variations')}",
  "@font-face{font-family:'Literata Variable';src:url(/assets/literata-greek-wght-normal-Ee55.woff2) format('woff2-variations')}",
  '.icon{background:url("data:image/svg+xml,%3Csvg%3E%3C/svg%3E")}',
].join('\n');

function cleanBuild(): Record<string, string | Buffer> {
  return {
    'index.html': page([BOOT, ...PRELOADS, APP_SCRIPT, STYLESHEET]),
    'assets/theme-boot-Ab12.js':
      "(function(){document.documentElement.setAttribute('data-theme','light')})();",
    'assets/index-Cc33.js': 'const docs="https://react.dev/errors/";import("./chunk-Ff66.js");',
    'assets/index-Dd44.css': CSS,
    'assets/literata-latin-wght-normal-Aa11.woff2': Buffer.alloc(45 * KB),
    'assets/atkinson-hyperlegible-next-latin-wght-normal-Bb22.woff2': Buffer.alloc(40 * KB),
    'assets/literata-greek-wght-normal-Ee55.woff2': Buffer.alloc(30 * KB),
    'licenses/Literata-OFL.txt': OFL,
    'licenses/AtkinsonHyperlegibleNext-OFL.txt': OFL.replace('Literata', 'Atkinson Hyperlegible'),
  };
}

let folder: string;
afterEach(() => rmSync(folder, { recursive: true, force: true }));

function build(files: Record<string, string | Buffer | null>): string {
  folder = mkdtempSync(join(tmpdir(), 'check-built-page-'));
  for (const [name, content] of Object.entries(files)) {
    if (content === null) continue;
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), content);
  }
  return folder;
}

function check(dir: string): { status: number | null; findings: Finding[] } {
  const run = spawnSync(process.execPath, [CHECK, dir, '--json'], { encoding: 'utf8' });
  return { status: run.status, findings: run.stdout ? (JSON.parse(run.stdout) as Finding[]) : [] };
}

function checkWith(overrides: Record<string, string | Buffer | null>) {
  return check(build({ ...cleanBuild(), ...overrides }));
}

const rules = (findings: Finding[]): string[] => findings.map((finding) => finding.rule);

describe('check-built-page', () => {
  it('passes a clean build', () => {
    const result = check(build(cleanBuild()));

    expect(result.findings).toEqual([]);
    expect(result.status).toBe(0);
  });

  it('exits 2 when the folder has no index.html', () => {
    const result = checkWith({ 'index.html': null });

    expect(result.status).toBe(2);
  });

  describe('(a) nothing from another host', () => {
    it('fails a CSS url() on another host, protocol-relative included', () => {
      const css = `${CSS}\n.a{background:url(https://fonts.example.com/x.png)}\n.b{background:url(//cdn.example.com/y.png)}`;

      const result = checkWith({ 'assets/index-Dd44.css': css });

      expect(rules(result.findings)).toEqual(['outside-url', 'outside-url']);
    });

    it('fails a CSS @import of another host', () => {
      const result = checkWith({
        'assets/index-Dd44.css': `@import "https://fonts.example.com/css2";\n${CSS}`,
      });

      expect(rules(result.findings)).toEqual(['outside-url']);
    });

    it('fails a <link> or <script src> on another host', () => {
      const html = page([
        BOOT,
        ...PRELOADS,
        '<link rel="stylesheet" href="https://fonts.example.com/css2">',
        '<script src="https://cdn.example.com/x.js"></script>',
        APP_SCRIPT,
        STYLESHEET,
      ]);

      const result = checkWith({ 'index.html': html });

      expect(rules(result.findings)).toEqual(['outside-url', 'outside-url']);
    });

    it('fails a script that imports code from another host', () => {
      const result = checkWith({
        'assets/index-Cc33.js': 'import("https://cdn.example.com/x.js");',
      });

      expect(rules(result.findings)).toEqual(['outside-url']);
    });
  });

  describe('(b) no inline code', () => {
    it('fails an inline script', () => {
      const html = page([
        BOOT,
        ...PRELOADS,
        '<script>window.x = 1</script>',
        APP_SCRIPT,
        STYLESHEET,
      ]);

      expect(rules(checkWith({ 'index.html': html }).findings)).toEqual(['inline-code']);
    });

    it('fails a <style> element and a style= attribute', () => {
      const html = page([
        BOOT,
        ...PRELOADS,
        '<style>body{color:red}</style>',
        APP_SCRIPT,
        STYLESHEET,
      ]).replace('<div id="root">', '<div id="root" style="color: red">');

      expect(rules(checkWith({ 'index.html': html }).findings)).toEqual([
        'inline-code',
        'inline-code',
      ]);
    });
  });

  describe('(c) the theme boot script', () => {
    it('fails a module, deferred or async boot script', () => {
      for (const attribute of ['type="module"', 'defer', 'async']) {
        const boot = `<script ${attribute} src="/assets/theme-boot-Ab12.js"></script>`;

        const result = checkWith({
          'index.html': page([boot, ...PRELOADS, APP_SCRIPT, STYLESHEET]),
        });
        rmSync(folder, { recursive: true, force: true });

        expect(rules(result.findings)).toEqual(['boot-script']);
      }
      folder = mkdtempSync(join(tmpdir(), 'check-built-page-'));
    });

    it('fails a boot script after the stylesheet', () => {
      const html = page([...PRELOADS, APP_SCRIPT, STYLESHEET, BOOT]);

      expect(rules(checkWith({ 'index.html': html }).findings)).toEqual(['boot-script']);
    });

    it('fails a page with no boot script, or one whose file is missing', () => {
      const missingTag = checkWith({ 'index.html': page([...PRELOADS, APP_SCRIPT, STYLESHEET]) });
      rmSync(folder, { recursive: true, force: true });
      const missingFile = checkWith({ 'assets/theme-boot-Ab12.js': null });

      expect(rules(missingTag.findings)).toEqual(['boot-script']);
      expect(rules(missingFile.findings)).toEqual(['missing-file']);
    });
  });

  describe('(d) font preloads', () => {
    it('fails a preload without crossorigin (the font would download twice)', () => {
      const html = page([
        BOOT,
        PRELOADS[0]!.replace(' crossorigin', ''),
        PRELOADS[1]!,
        APP_SCRIPT,
        STYLESHEET,
      ]);

      expect(rules(checkWith({ 'index.html': html }).findings)).toEqual(['preload']);
    });

    it('fails a preload without as="font" or type="font/woff2"', () => {
      const html = page([
        BOOT,
        PRELOADS[0]!.replace(' type="font/woff2"', ''),
        PRELOADS[1]!,
        APP_SCRIPT,
        STYLESHEET,
      ]);

      expect(rules(checkWith({ 'index.html': html }).findings)).toEqual(['preload']);
    });

    it('fails a preload of a file that is not in the build', () => {
      const result = checkWith({
        'assets/atkinson-hyperlegible-next-latin-wght-normal-Bb22.woff2': null,
      });

      expect(rules(result.findings)).toContain('missing-file');
    });
  });

  describe('(e) font files and budgets', () => {
    it('fails an @font-face url() whose file is missing', () => {
      const result = checkWith({ 'assets/literata-greek-wght-normal-Ee55.woff2': null });

      expect(result.findings).toEqual([
        expect.objectContaining({ rule: 'missing-file', file: 'assets/index-Dd44.css' }),
      ]);
    });

    it('fails when the preloaded fonts are over 100 KB together', () => {
      const result = checkWith({
        'assets/literata-latin-wght-normal-Aa11.woff2': Buffer.alloc(61 * KB),
      });

      expect(rules(result.findings)).toEqual(['font-budget']);
    });

    it('fails when all fonts together reach 1 MB', () => {
      const result = checkWith({
        'assets/literata-greek-wght-normal-Ee55.woff2': Buffer.alloc(940 * KB),
      });

      expect(rules(result.findings)).toEqual(['font-budget']);
    });
  });

  describe('(f) font licences', () => {
    it('fails when a licence file is missing', () => {
      const result = checkWith({ 'licenses/AtkinsonHyperlegibleNext-OFL.txt': null });

      expect(rules(result.findings)).toEqual(['licence']);
    });

    it('fails when a licence file is not the OFL 1.1 text', () => {
      const result = checkWith({ 'licenses/Literata-OFL.txt': 'MIT License\n' });

      expect(rules(result.findings)).toEqual(['licence']);
    });
  });
});
