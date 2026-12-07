// Fills the two placeholders in web/index.html: the theme boot script and the font preloads.
// Why a plugin: the boot script must be a classic (not module) script that runs before the
// stylesheet, and it must have a hashed name, because the gateway caches /assets/* for a year.
// The preloads must name the exact hashed font files Vite emits.
import { readFileSync } from 'node:fs';
import type { Plugin, ResolvedConfig } from 'vite';

const BOOT_SOURCE = new URL('./theme-boot.js', import.meta.url);
const BOOT_NAME = 'theme-boot.js';
const BOOT_PLACEHOLDER = '<!--theme-boot-->';
const PRELOAD_PLACEHOLDER = '<!--font-preload-->';

/**
 * The Latin files of the two bundled families: on the first screen of every page. Other
 * subsets load only when a page shows their characters, so they are not preloaded.
 */
export const PRELOADED_FONTS = [
  'literata-latin-wght-normal',
  'atkinson-hyperlegible-next-latin-wght-normal',
];

interface BundleFile {
  fileName: string;
  names?: string[];
}

function emittedFile(
  bundle: Record<string, BundleFile>,
  matches: (name: string) => boolean,
): string {
  const found = Object.values(bundle).find((file) => (file.names ?? []).some(matches));
  if (!found) throw new Error('page-head: an expected file is missing from the build');
  return found.fileName;
}

function fontPreload(fileName: string): string {
  // crossorigin is required: fonts are fetched in CORS mode, so without it the browser
  // downloads the file twice.
  return `<link rel="preload" as="font" type="font/woff2" href="/${fileName}" crossorigin>`;
}

function replacePlaceholder(html: string, placeholder: string, replacement: string): string {
  if (!html.includes(placeholder)) throw new Error(`page-head: ${placeholder} is missing`);
  return html.replace(placeholder, replacement);
}

export function pageHead(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'llm-gateway:page-head',
    configResolved(resolved) {
      config = resolved;
    },
    buildStart() {
      if (config.command !== 'build') return;
      this.emitFile({ type: 'asset', name: BOOT_NAME, source: readFileSync(BOOT_SOURCE, 'utf8') });
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, context) {
        if (!context.bundle) {
          // Dev server: Vite serves web/theme-boot.js as it is; fonts load without preload.
          const withBoot = replacePlaceholder(
            html,
            BOOT_PLACEHOLDER,
            `<script src="/${BOOT_NAME}"></script>`,
          );
          return replacePlaceholder(withBoot, PRELOAD_PLACEHOLDER, '');
        }
        const bundle = context.bundle as unknown as Record<string, BundleFile>;
        const bootFile = emittedFile(bundle, (name) => name === BOOT_NAME);
        const preloads = PRELOADED_FONTS.map((font) =>
          fontPreload(emittedFile(bundle, (name) => name === `${font}.woff2`)),
        );
        const withBoot = replacePlaceholder(
          html,
          BOOT_PLACEHOLDER,
          `<script src="/${bootFile}"></script>`,
        );
        return replacePlaceholder(withBoot, PRELOAD_PLACEHOLDER, preloads.join('\n    '));
      },
    },
  };
}
