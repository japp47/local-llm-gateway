#!/usr/bin/env node
/**
 * check-styles: the automatic half of the frontend-production rules, run on the web page's
 * stylesheets (web/src/styles/). Node built-ins only.
 *
 *   (a) Colours: reads the --color-* tokens of tokens.css in its four blocks (light, dark, and
 *       each with `prefers-contrast: more`) and every pair in contrast-pairs.json. Computes
 *       WCAG 2.2 contrast without rounding and fails a pair under its minimum. Also fails a pair
 *       naming an unknown token, a token defined in one theme only, and a colour token that is
 *       in no pair and not listed as decorative, so a new colour can't skip the check.
 *   (b) Colour literals (hex, rgb(), hsl(), oklch(), named colours...) anywhere but tokens.css,
 *       unless the line says why: `/* allow-colour: <reason> *\/`. System colours,
 *       `transparent` and `currentColor` are fine.
 *   (c) Type and layout: no italics, no font size in px (except inside max(), the iOS field
 *       rule), no font size on html/:root, at most one width breakpoint.
 *
 * Usage: node check-styles.mjs <styles folder> [--json]
 * Exit codes: 0 no findings, 1 at least one finding, 2 could not run.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const TOKENS_FILE = 'tokens.css';
const PAIRS_FILE = 'contrast-pairs.json';
const LOWEST_MINIMUM = 3; // WCAG 1.4.11 non-text; text is 4.5 (1.4.3)

// CSS named colours (CSS Color 4). System colours (Canvas, CanvasText, Highlight...),
// `transparent` and `currentColor` are deliberately not here: they are allowed.
const NAMED_COLOURS =
  `aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond
blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson
cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta
darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray
darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick
floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey
honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon
lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink
lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime
limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen
mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose
moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen
paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red
rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue
slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white
whitesmoke yellow yellowgreen`.split(/\s+/);

const HEX_RE = /#[0-9a-f]{3,8}(?![\w-])/i;
const COLOUR_FUNCTION_RE = /(?<![\w-])(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i;
const NAMED_RE = new RegExp(`(?<![\\w-])(${NAMED_COLOURS.join('|')})(?![\\w-])`, 'i');
const ALLOW_COLOUR_RE = /allow-colour:\s*\S/;

// ------------------------------------------------------------------------------------------
// A small CSS reader: declarations and block preludes with their line numbers and nesting.
// Enough for our own stylesheets; not a general parser.
// ------------------------------------------------------------------------------------------

function blankComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
}

function readCss(source) {
  const text = blankComments(source);
  const declarations = [];
  const blocks = [];
  const stack = [];
  let start = 0;
  let parens = 0;
  let quote = null;
  let line = 1;
  let chunkLine = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') line++;
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (chunkLine === null && !/\s/.test(ch)) chunkLine = line;
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') parens++;
    else if (ch === ')') parens--;
    else if (parens === 0 && ch === '{') {
      const prelude = text.slice(start, i).trim();
      blocks.push({ prelude, line: chunkLine ?? line, context: [...stack] });
      stack.push(prelude);
      start = i + 1;
      chunkLine = null;
    } else if (parens === 0 && (ch === ';' || ch === '}')) {
      const chunk = text.slice(start, i);
      const colon = chunk.indexOf(':');
      if (stack.length && colon > 0) {
        const name = chunk.slice(0, colon).trim();
        declarations.push({
          property: name.startsWith('--') ? name : name.toLowerCase(),
          value: chunk.slice(colon + 1).trim(),
          line: chunkLine ?? line,
          endLine: line,
          context: [...stack],
        });
      }
      if (ch === '}') stack.pop();
      start = i + 1;
      chunkLine = null;
    }
  }
  return { declarations, blocks };
}

// ------------------------------------------------------------------------------------------
// (a) colour tokens and contrast
// ------------------------------------------------------------------------------------------

function luminance(hex) {
  const digits = hex.length === 4 ? [...hex.slice(1)].map((d) => d + d).join('') : hex.slice(1);
  const channel = (index) => {
    const value = parseInt(digits.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Shown cut down, never rounded up: 4.499 prints as 4.49, so the message matches the verdict. */
const shown = (ratio) => (Math.floor(ratio * 100) / 100).toFixed(2);

function themeOf(context) {
  const media = context.filter((entry) => entry.startsWith('@'));
  const selector = [...context].reverse().find((entry) => !entry.startsWith('@')) ?? '';
  const more = media.some((entry) => /prefers-contrast:\s*more/.test(entry));
  const otherMedia = media.some((entry) => !/prefers-contrast:\s*more/.test(entry));
  if (otherMedia || !selector.includes(':root')) return null;
  const dark = /data-theme=['"]?dark/.test(selector);
  return `${dark ? 'dark' : 'light'}${more ? '+more' : ''}`;
}

function readTokens(css, findings) {
  const themes = {
    light: new Map(),
    dark: new Map(),
    'light+more': new Map(),
    'dark+more': new Map(),
  };
  for (const declaration of readCss(css).declarations) {
    if (!declaration.property.startsWith('--color-')) continue;
    const theme = themeOf(declaration.context);
    const name = declaration.property.slice('--color-'.length);
    if (!theme) {
      findings.push({
        rule: 'token-block',
        file: TOKENS_FILE,
        line: declaration.line,
        message: `--color-${name} is outside the four theme blocks (light, dark, and each under prefers-contrast: more), so no contrast check covers it.`,
      });
      continue;
    }
    themes[theme].set(name, { value: declaration.value, line: declaration.line });
  }
  return themes;
}

function resolveColour(name, palette, seen = new Set()) {
  const token = palette.get(name);
  if (!token || seen.has(name)) return null;
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(token.value)) return token.value;
  const reference = /^var\(--color-([\w-]+)\)$/.exec(token.value);
  return reference ? resolveColour(reference[1], palette, new Set([...seen, name])) : null;
}

function readPairs(text, findings) {
  const file = JSON.parse(text);
  const pairs = Array.isArray(file.pairs) ? file.pairs : [];
  const decorative = Array.isArray(file.decorative) ? file.decorative : [];
  const problem = (message) =>
    findings.push({ rule: 'pairs-file', file: PAIRS_FILE, line: 0, message });
  if (!Array.isArray(file.pairs)) problem('"pairs" must be a list of { fg, bg, min, where }.');
  const validPairs = pairs.filter((pair, index) => {
    const ok =
      typeof pair?.fg === 'string' &&
      typeof pair.bg === 'string' &&
      typeof pair.min === 'number' &&
      pair.min >= LOWEST_MINIMUM &&
      typeof pair.where === 'string' &&
      pair.where.trim() !== '';
    if (!ok)
      problem(`pair ${index + 1} needs fg, bg, where and a min of at least ${LOWEST_MINIMUM}.`);
    return ok;
  });
  const validDecorative = decorative.filter((entry, index) => {
    const ok =
      typeof entry?.token === 'string' &&
      typeof entry.reason === 'string' &&
      entry.reason.trim() !== '';
    if (!ok) problem(`decorative entry ${index + 1} needs a token and a reason.`);
    return ok;
  });
  return { pairs: validPairs, decorative: validDecorative };
}

function checkColours(folder, findings) {
  const themes = readTokens(readFileSync(join(folder, TOKENS_FILE), 'utf8'), findings);
  const { pairs, decorative } = readPairs(readFileSync(join(folder, PAIRS_FILE), 'utf8'), findings);
  const known = new Set([...themes.light.keys(), ...themes.dark.keys()]);

  for (const [one, other] of [
    ['light', 'dark'],
    ['dark', 'light'],
  ]) {
    for (const [name, token] of themes[one]) {
      if (themes[other].has(name)) continue;
      findings.push({
        rule: 'one-theme-only',
        file: TOKENS_FILE,
        line: token.line,
        message: `--color-${name} is set for ${one} but not for ${other}; every colour needs both.`,
      });
    }
  }
  for (const base of ['light', 'dark']) {
    for (const [name, token] of themes[`${base}+more`]) {
      if (themes[base].has(name)) continue;
      findings.push({
        rule: 'unknown-token',
        file: TOKENS_FILE,
        line: token.line,
        message: `--color-${name} is overridden for ${base} + more contrast but not defined for ${base}.`,
      });
    }
  }

  const named = new Set();
  for (const pair of pairs) {
    for (const name of [pair.fg, pair.bg]) {
      named.add(name);
      if (!known.has(name)) {
        findings.push({
          rule: 'unknown-token',
          file: PAIRS_FILE,
          line: 0,
          message: `the pair "${pair.where}" names --color-${name}, which tokens.css does not define.`,
        });
      }
    }
  }
  for (const entry of decorative) {
    named.add(entry.token);
    if (!known.has(entry.token)) {
      findings.push({
        rule: 'unknown-token',
        file: PAIRS_FILE,
        line: 0,
        message: `decorative lists --color-${entry.token}, which tokens.css does not define.`,
      });
    }
  }
  for (const name of known) {
    if (named.has(name)) continue;
    const token = themes.light.get(name) ?? themes.dark.get(name);
    findings.push({
      rule: 'unchecked-colour',
      file: TOKENS_FILE,
      line: token.line,
      message: `--color-${name} is in no contrast pair. Add the pairs it is used in, or list it under "decorative" with a reason.`,
    });
  }

  const checked = [
    { label: 'light', palette: themes.light, overrides: null },
    { label: 'dark', palette: themes.dark, overrides: null },
    {
      label: 'light + more contrast',
      palette: new Map([...themes.light, ...themes['light+more']]),
      overrides: themes['light+more'],
    },
    {
      label: 'dark + more contrast',
      palette: new Map([...themes.dark, ...themes['dark+more']]),
      overrides: themes['dark+more'],
    },
  ];
  for (const { label, palette, overrides } of checked) {
    for (const pair of pairs) {
      if (!known.has(pair.fg) || !known.has(pair.bg)) continue;
      // Under "more contrast", a pair with neither token overridden is the base pair again.
      if (overrides && !overrides.has(pair.fg) && !overrides.has(pair.bg)) continue;
      const fg = resolveColour(pair.fg, palette);
      const bg = resolveColour(pair.bg, palette);
      const line = (palette.get(pair.fg) ?? palette.get(pair.bg))?.line ?? 0;
      if (!fg || !bg) {
        if (!palette.has(pair.fg) || !palette.has(pair.bg)) continue; // reported as one-theme-only
        findings.push({
          rule: 'token-format',
          file: TOKENS_FILE,
          line,
          message: `${pair.fg} on ${pair.bg} in ${label}: colour tokens must be #rgb, #rrggbb or var(--color-...) so contrast can be checked.`,
        });
        continue;
      }
      const ratio = contrast(fg, bg);
      if (ratio >= pair.min) continue;
      findings.push({
        rule: 'contrast',
        file: TOKENS_FILE,
        line,
        message: `${pair.fg} on ${pair.bg} is ${shown(ratio)}:1 in ${label}; needs at least ${pair.min}:1 (${pair.where}).`,
      });
    }
  }
}

// ------------------------------------------------------------------------------------------
// (b) colour literals and (c) type and layout rules
// ------------------------------------------------------------------------------------------

function withoutStringsAndUrls(value) {
  return value.replace(/"[^"]*"|'[^']*'/g, '""').replace(/url\([^)]*\)/gi, 'url()');
}

function withoutMax(value) {
  let out = value;
  for (;;) {
    const start = out.search(/(?<![\w-])max\(/i);
    if (start < 0) return out;
    let depth = 0;
    let end = start + 3;
    for (; end < out.length; end++) {
      if (out[end] === '(') depth++;
      else if (out[end] === ')' && --depth === 0) break;
    }
    out = out.slice(0, start) + out.slice(end + 1);
  }
}

const innermostSelector = (context) =>
  [...context].reverse().find((entry) => !entry.startsWith('@')) ?? '';
const isRootSelector = (selector) =>
  selector.split(',').some((part) => ['html', ':root'].includes(part.trim()));

function checkStylesheet(file, source, findings, breakpoints) {
  const lines = source.split('\n');
  const { declarations, blocks } = readCss(source);
  const add = (rule, line, message) => findings.push({ rule, file, line, message });

  for (const declaration of declarations) {
    const { property, value, line } = declaration;
    const plain = withoutStringsAndUrls(value);

    if (file !== TOKENS_FILE && property !== 'font-family') {
      const literal = HEX_RE.exec(plain) ?? COLOUR_FUNCTION_RE.exec(plain) ?? NAMED_RE.exec(plain);
      const reasoned = lines
        .slice(line - 1, declaration.endLine)
        .some((text) => ALLOW_COLOUR_RE.test(text));
      if (literal && !reasoned) {
        add(
          'colour-literal',
          line,
          `"${literal[0].replace(/\($/, '()')}" in ${property}: use a --color-* token from tokens.css, or say why on the line with /* allow-colour: <reason> */.`,
        );
      }
    }

    const fontStyle = property === 'font-style' ? plain : property === 'font' ? plain : '';
    if (/(?<![\w-])(italic|oblique)(?![\w-])/i.test(fontStyle)) {
      add(
        'italic',
        line,
        'No italics: they are harder to read, for dyslexic readers most of all. Use weight or colour for emphasis.',
      );
    }

    if (property === 'font-size' || property === 'font') {
      if (/\d(\.\d+)?px(?![\w-])/i.test(withoutMax(plain))) {
        add(
          'px-font-size',
          line,
          "Font sizes in rem so the reader's text size setting applies. px is only allowed inside max(), e.g. max(1rem, 16px) for fields on iOS.",
        );
      }
      if (isRootSelector(innermostSelector(declaration.context))) {
        add(
          'root-font-size',
          line,
          'Do not set a font size on html or :root: it overrides the size the reader chose in their browser.',
        );
      }
    }
  }

  for (const block of blocks) {
    if (!/^@media\b/i.test(block.prelude)) continue;
    const values = [
      ...[...block.prelude.matchAll(/(?:max|min)-width\s*:\s*([^)\s]+)/gi)].map(
        (match) => match[1],
      ),
      ...[...block.prelude.matchAll(/width\s*[<>]=?\s*([^)\s]+)/gi)].map((match) => match[1]),
    ];
    for (const value of values) {
      if (!breakpoints.has(value)) breakpoints.set(value, { file, line: block.line });
    }
  }
}

// ------------------------------------------------------------------------------------------

function stylesheets(folder) {
  const found = [];
  for (const entry of readdirSync(folder)) {
    const path = join(folder, entry);
    if (statSync(path).isDirectory()) found.push(...stylesheets(path));
    else if (entry.endsWith('.css')) found.push(path);
  }
  return found.sort();
}

function main(argv) {
  const json = argv.includes('--json');
  const folder = argv.find((arg) => !arg.startsWith('--'));
  if (!folder || !existsSync(folder)) {
    console.error('Usage: node check-styles.mjs <styles folder> [--json]');
    return 2;
  }
  for (const needed of [TOKENS_FILE, PAIRS_FILE]) {
    if (!existsSync(join(folder, needed))) {
      console.error(`check-styles: ${needed} is missing from ${folder}.`);
      return 2;
    }
  }

  const findings = [];
  try {
    checkColours(folder, findings);
  } catch (error) {
    console.error(`check-styles: could not read the tokens or ${PAIRS_FILE}: ${error.message}`);
    return 2;
  }
  const breakpoints = new Map();
  for (const path of stylesheets(folder)) {
    checkStylesheet(relative(folder, path), readFileSync(path, 'utf8'), findings, breakpoints);
  }
  if (breakpoints.size > 1) {
    const [, second] = [...breakpoints.values()];
    findings.push({
      rule: 'breakpoints',
      file: second.file,
      line: second.line,
      message: `One layout breakpoint only; found ${[...breakpoints.keys()].join(', ')}. Let the layout flow between sizes instead.`,
    });
  }

  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  if (json) {
    console.log(JSON.stringify(findings, null, 2));
  } else if (!findings.length) {
    console.log('check-styles: no findings.');
  } else {
    for (const finding of findings)
      console.log(`[${finding.rule}] ${finding.file}:${finding.line}\n      ${finding.message}`);
    console.log(`\ncheck-styles: ${findings.length} finding(s).`);
  }
  return findings.length ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
