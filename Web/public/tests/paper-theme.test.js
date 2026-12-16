// Paper is a third Background beside Light and Dark, for every theme color.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { suite, test, expect, expectEqual } from './harness.js';
import { buildPaperCss, contrast, accentBackdrops } from '../../tools/generate-paper-css.mjs';

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');

const colors = ['blue', 'yellow', 'pink', 'green', 'purple', 'pico8', 'black', 'brown'];
const paperCss = read('../css/paper.css');
const themeJs = read('../app/ui/theme.js');

suite('Paper theme', () => {
  test('every theme color has a Paper block', () => {
    for (const color of colors) {
      expect(
        paperCss.includes(`[data-theme-color="${color}"][data-appearance="paper"]`),
        `${color} has no Paper block`
      );
    }
  });

  test('Paper is offered as a Background beside Light and Dark', () => {
    expect(/id: 'paper',\s*title: 'Paper'/.test(themeJs), 'Paper is not in APPEARANCE_MODES');
  });

  test('both pages load paper.css', () => {
    expect(read('../index.php').includes('css/paper.css'), 'index.php');
    expect(read('./index.php').includes('../css/paper.css'), 'tests/index.php');
  });

  test('committed paper.css matches the generator output', () => {
    expectEqual(paperCss, buildPaperCss(read('../css/themes.css')));
  });

  test('accent reads as text on every Paper surface for all eight colors', () => {
    for (const color of colors) {
      const block = paperCss.split(`[data-theme-color="${color}"][data-appearance="paper"]`)[1].split('}')[0];
      const vars = Object.fromEntries([...block.matchAll(/--me-([a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
      for (const bg of accentBackdrops(vars, vars.accent)) {
        expect(contrast(vars.accent, bg) >= 4.5, `${color} accent on ${bg}`);
      }
      expect(contrast(vars['selection-text'], vars['selection-background']) >= 4.5, `${color} selection text`);
      expect(contrast(vars['primary-text'], vars['canvas-background']) >= 4.5, `${color} primary text`);
      expect(contrast(vars['secondary-text'], vars['canvas-background']) >= 4.5, `${color} secondary text`);
    }
  });
});

// Behavior: drive the real theme module against a stand-in page and storage.
suite('Paper theme behavior', () => {
  const storage = new Map();
  const root = { dataset: {}, style: { setProperty() {} } };
  let loads = 0;
  const load = async () => (await import(`../app/ui/theme.js?load=${loads++}`)).theme;

  test('Paper survives a color change, persists across reload, and Dark replaces it', async () => {
    const saved = ['localStorage', 'window', 'document'].map((k) => [k, globalThis[k]]);
    globalThis.localStorage = {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => storage.set(key, String(value)),
    };
    globalThis.window = { matchMedia: () => ({ matches: false }) };
    globalThis.document = { documentElement: root };
    try {
      await run();
    } finally {
      for (const [k, v] of saved) {
        if (v === undefined) delete globalThis[k];
        else globalThis[k] = v;
      }
    }
  });

  async function run() {
    let theme = await load();
    theme.set('blue', 'paper');
    expectEqual(root.dataset.appearance, 'paper');
    theme.set('pink');
    expectEqual(root.dataset.themeColor, 'pink');
    expectEqual(root.dataset.appearance, 'paper');

    theme = await load(); // reload
    theme.apply();
    expectEqual(theme.mode, 'paper');
    expectEqual(theme.color, 'pink');
    expectEqual(root.dataset.appearance, 'paper');

    theme.set(undefined, 'dark');
    expectEqual(root.dataset.appearance, 'dark');
    expectEqual(storage.get('editorAppearanceMode'), 'dark');
    theme = await load();
    expectEqual(theme.mode, 'dark');
  }
});
