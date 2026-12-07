#!/usr/bin/env node
/**
 * check-built-page: checks the built web page (dist/web) for what the CSP, the privacy promise
 * and the font budget depend on. Node built-ins only. Run after `npm run build`; CI, the
 * `page` quality gate and pack-smoke run it.
 *
 *   (a) Nothing from another host: every src/href in index.html is under /assets/ (or the
 *       `data:,` icon); every CSS url() and @import is same-origin or data:; no script imports
 *       code by absolute URL.
 *   (b) No inline code: every <script> has src and no body, no <style>, no style= or on*=.
 *   (c) The theme boot script is a classic script (no type="module", defer, async) placed
 *       before the first stylesheet, so the page never flashes the wrong theme.
 *   (d) Every font preload has as="font", type="font/woff2" and crossorigin (without it the
 *       browser downloads the font twice).
 *   (e) Every local file the page or its CSS names exists; the preloaded fonts are at most
 *       100 KB together (first visit) and all .woff2 files stay under 1 MB (package size).
 *   (f) The OFL licence text ships for each bundled font family.
 *
 * Usage: node check-built-page.mjs <dist/web> [--json]
 * Exit codes: 0 no findings, 1 at least one finding, 2 could not run.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const KB = 1024;
const PRELOAD_BUDGET = 100 * KB;
const ALL_FONTS_BUDGET = 1024 * KB;
const LICENCES = ['Literata-OFL.txt', 'AtkinsonHyperlegibleNext-OFL.txt'];
const OFL_TITLE = 'SIL OPEN FONT LICENSE Version 1.1';
const BOOT_SCRIPT_RE = /\/theme-boot[-.][^/]*\.js$/;
const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

function attributes(tag) {
  const found = new Map();
  const body = tag.replace(/^<\w+/, '').replace(/\/?>$/, '');
  for (const match of body.matchAll(/([^\s=/>]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g)) {
    found.set(
      match[1].toLowerCase(),
      match[2] === undefined ? '' : match[2].replace(/^["']|["']$/g, ''),
    );
  }
  return found;
}

const isOutside = (url) =>
  url.startsWith('//') || (SCHEME_RE.test(url) && !url.toLowerCase().startsWith('data:'));

function filesUnder(folder) {
  if (!existsSync(folder)) return [];
  const found = [];
  for (const entry of readdirSync(folder)) {
    const path = join(folder, entry);
    if (statSync(path).isDirectory()) found.push(...filesUnder(path));
    else found.push(path);
  }
  return found.sort();
}

function checkIndex(root, html, add) {
  const fileExists = (url) => existsSync(join(root, url.split(/[?#]/)[0]));
  const tags = [...html.matchAll(/<(script|link|style|img|a|iframe|source)\b[^>]*>/gi)].map(
    (match) => ({
      name: match[1].toLowerCase(),
      at: match.index,
      tag: match[0],
      attrs: attributes(match[0]),
    }),
  );

  // (a) every reference stays on /assets/, and (e) exists
  for (const { tag, attrs } of tags) {
    for (const key of ['src', 'href']) {
      const url = attrs.get(key);
      if (url === undefined) continue;
      if (url === 'data:,') continue;
      if (!url.startsWith('/assets/')) {
        add(
          'outside-url',
          'index.html',
          `${tag} loads ${url}; the page may load only /assets/* from the gateway.`,
        );
      } else if (!fileExists(url)) {
        add('missing-file', 'index.html', `${url} is not in the build.`);
      }
    }
  }

  // (b) no inline code
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = attributes(`<script${match[1]}>`);
    if (!attrs.has('src') || match[2].trim() !== '') {
      add(
        'inline-code',
        'index.html',
        'Inline script: the CSP blocks it. Put the code in a file under /assets/.',
      );
    }
  }
  if (/<style\b/i.test(html))
    add('inline-code', 'index.html', '<style> element: the CSP blocks it. Use a stylesheet.');
  for (const match of html.matchAll(/<[a-z][^>]*\s(style|on[a-z]+)\s*=/gi)) {
    add(
      'inline-code',
      'index.html',
      `${match[1]}= attribute: the CSP blocks it. Use a class or a script file.`,
    );
  }

  // (c) the theme boot script
  const boot = tags.find(
    ({ name, attrs }) => name === 'script' && BOOT_SCRIPT_RE.test(attrs.get('src') ?? ''),
  );
  const firstStylesheet = tags.find(
    ({ name, attrs }) =>
      name === 'link' && (attrs.get('rel') ?? '').split(/\s+/).includes('stylesheet'),
  );
  if (!boot) {
    add(
      'boot-script',
      'index.html',
      'No theme boot script: the page would flash the wrong theme on load.',
    );
  } else {
    const waits = ['defer', 'async'].filter((key) => boot.attrs.has(key));
    if (boot.attrs.get('type') === 'module') waits.push('type="module"');
    if (waits.length) {
      add(
        'boot-script',
        'index.html',
        `The theme boot script has ${waits.join(', ')}: it must run at once, as a classic script.`,
      );
    }
    if (firstStylesheet && firstStylesheet.at < boot.at) {
      add(
        'boot-script',
        'index.html',
        'The theme boot script comes after the stylesheet: it must come first so the theme is set before the page paints.',
      );
    }
  }

  // (d) font preloads
  const preloads = tags.filter(
    ({ name, attrs }) => name === 'link' && attrs.get('rel') === 'preload',
  );
  for (const { tag, attrs } of preloads) {
    const missing = [];
    if (attrs.get('as') !== 'font') missing.push('as="font"');
    if (attrs.get('type') !== 'font/woff2') missing.push('type="font/woff2"');
    if (!attrs.has('crossorigin'))
      missing.push('crossorigin (without it the font downloads twice)');
    if (missing.length) add('preload', 'index.html', `${tag} needs ${missing.join(', ')}.`);
  }
  return preloads
    .map(({ attrs }) => attrs.get('href'))
    .filter((href) => href?.startsWith('/assets/'));
}

function checkCss(root, path, add) {
  const file = relative(root, path);
  const css = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const imports = [
    ...css.matchAll(/@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^\s;)]+))/gi),
  ].map((match) => match[1] ?? match[2] ?? match[3]);
  const withoutImports = css.replace(/@import[^;]*;/gi, '');
  const urls = [...withoutImports.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi)].map(
    (match) => (match[1] ?? match[2] ?? match[3]).trim(),
  );
  for (const url of [...imports, ...urls]) {
    if (url.toLowerCase().startsWith('data:') || url.startsWith('#') || url === '') continue;
    if (isOutside(url)) {
      add(
        'outside-url',
        file,
        `${url} is on another host; the page may load only files from the gateway.`,
      );
      continue;
    }
    const local = url.split(/[?#]/)[0];
    const target = local.startsWith('/') ? join(root, local) : join(dirname(path), local);
    if (!existsSync(target)) add('missing-file', file, `${url} is not in the build.`);
  }
}

function checkScript(root, path, add) {
  const js = readFileSync(path, 'utf8');
  const absolute = String.raw`((?:[a-z][a-z0-9+.-]*:)?\/\/[^"'\x60]*)`;
  const patterns = [
    new RegExp(String.raw`\bimport\s*\(\s*["'\x60]${absolute}`, 'gi'),
    new RegExp(String.raw`\b(?:from|import)\s*["']${absolute}`, 'gi'),
  ];
  for (const pattern of patterns) {
    for (const match of js.matchAll(pattern)) {
      add(
        'outside-url',
        relative(root, path),
        `imports code from ${match[1]}; the page may load only files from the gateway.`,
      );
    }
  }
}

function checkFonts(root, preloaded, add) {
  const sizeOf = (path) => (existsSync(path) ? statSync(path).size : 0);
  const preloadBytes = preloaded.reduce((sum, href) => sum + sizeOf(join(root, href)), 0);
  if (preloadBytes > PRELOAD_BUDGET) {
    add(
      'font-budget',
      'index.html',
      `The preloaded fonts are ${(preloadBytes / KB).toFixed(1)} KB; the first-visit budget is ${PRELOAD_BUDGET / KB} KB.`,
    );
  }
  const allBytes = filesUnder(root)
    .filter((path) => path.endsWith('.woff2'))
    .reduce((sum, path) => sum + sizeOf(path), 0);
  if (allBytes >= ALL_FONTS_BUDGET) {
    add(
      'font-budget',
      'assets',
      `All fonts together are ${(allBytes / KB).toFixed(1)} KB; they must stay under ${ALL_FONTS_BUDGET / KB} KB (package size).`,
    );
  }
}

function checkLicences(root, add) {
  for (const name of LICENCES) {
    const path = join(root, 'licenses', name);
    if (!existsSync(path)) {
      add(
        'licence',
        `licenses/${name}`,
        'Missing: the OFL requires its text to ship with the font.',
      );
    } else if (!readFileSync(path, 'utf8').includes(OFL_TITLE)) {
      add('licence', `licenses/${name}`, `Does not contain "${OFL_TITLE}".`);
    }
  }
}

function main(argv) {
  const json = argv.includes('--json');
  const root = argv.find((arg) => !arg.startsWith('--'));
  if (!root || !existsSync(join(root, 'index.html'))) {
    console.error(
      'Usage: node check-built-page.mjs <dist/web> [--json]  (the folder must hold index.html; run npm run build first)',
    );
    return 2;
  }

  const findings = [];
  const add = (rule, file, message) => findings.push({ rule, file, message });
  const preloaded = checkIndex(root, readFileSync(join(root, 'index.html'), 'utf8'), add);
  for (const path of filesUnder(join(root, 'assets'))) {
    if (path.endsWith('.css')) checkCss(root, path, add);
    else if (path.endsWith('.js')) checkScript(root, path, add);
  }
  checkFonts(root, preloaded, add);
  checkLicences(root, add);

  if (json) {
    console.log(JSON.stringify(findings, null, 2));
  } else if (!findings.length) {
    console.log(`check-built-page: ${root} is clean.`);
  } else {
    for (const finding of findings)
      console.log(`[${finding.rule}] ${finding.file}\n      ${finding.message}`);
    console.log(`\ncheck-built-page: ${findings.length} finding(s).`);
  }
  return findings.length ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
