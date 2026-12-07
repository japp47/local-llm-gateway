// The two bundled fonts are under the SIL OFL 1.1, which requires its text to ship with them.
// web/public/licenses/ holds the copies (Vite copies them to dist/web/licenses/, which the npm
// package includes). A version bump that changes a package's licence text fails here.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

const FONTS = [
  { packageName: '@fontsource-variable/literata', copy: 'Literata-OFL.txt' },
  {
    packageName: '@fontsource-variable/atkinson-hyperlegible-next',
    copy: 'AtkinsonHyperlegibleNext-OFL.txt',
  },
];

describe('font licences', () => {
  for (const { packageName, copy } of FONTS) {
    it(`${copy} is the licence of ${packageName}, unchanged`, () => {
      const packageLicence = readFileSync(require.resolve(`${packageName}/LICENSE`), 'utf8');
      const committed = readFileSync(
        new URL(`../public/licenses/${copy}`, import.meta.url),
        'utf8',
      );

      expect(committed).toBe(packageLicence);
      expect(committed).toContain('SIL OPEN FONT LICENSE Version 1.1');
    });
  }
});
