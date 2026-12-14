// Browser test runner: the editor itself, in headless Chromium.
//
// It runs two things against the working tree, each on PHP's built-in server
// with a throwaway copy of Web/seed as the workspace, so no real document is
// ever read or written:
//
//   1. The /tests/ page: every suite run.mjs runs, plus the DOM suites that
//      only make sense in a browser.
//   2. Every Web/public/tests/browser/*.browser.mjs scenario. Each exports a
//      default async function that gets { page, base, expect } (the page is
//      already on the editor) and throws when the app misbehaves. An optional
//      `viewport` export ({ width, height }) sets the window size.
//
// It needs `php` and Playwright with Chromium. PLAYWRIGHT_MODULE may point at
// an installed playwright/index.mjs; otherwise `playwright` is imported. With
// SCREENSHOTS_DIR set to a folder, it saves a screenshot after every scenario.
//
//     node Web/tests/browser.mjs
//     SCREENSHOTS_DIR=/tmp/shots node Web/tests/browser.mjs Web/public/tests/browser/menu.browser.mjs

import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const scenarios = join(web, 'public', 'tests', 'browser');
const shots = process.env.SCREENSHOTS_DIR ? resolve(process.env.SCREENSHOTS_DIR) : null;
if (shots) mkdirSync(shots, { recursive: true });

const red = (text) => `\u001b[31m${text}\u001b[0m`;
const green = (text) => `\u001b[32m${text}\u001b[0m`;
const dim = (text) => `\u001b[2m${text}\u001b[0m`;

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');

function freePort() {
  return new Promise((done, fail) => {
    const server = createServer();
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

/** PHP's built-in server on the working tree, with a fresh seeded workspace. */
async function serve() {
  const workspace = mkdtempSync(join(tmpdir(), 'klear-workspace-'));
  cpSync(join(web, 'seed'), workspace, { recursive: true });
  const port = await freePort();
  const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', join(web, 'public')], {
    env: { ...process.env, MARKDOWN_EDITOR_WORKSPACE: workspace },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await fetch(`${base}/`).then((response) => response.ok, () => false)) {
      return { base, stop: () => (php.kill(), rmSync(workspace, { recursive: true, force: true })) };
    }
    await new Promise((wait) => setTimeout(wait, 100));
  }
  php.kill();
  throw new Error('PHP\'s built-in server did not start.');
}

function expect(condition, message = 'expectation failed') {
  if (!condition) throw new Error(message);
}

const browser = await chromium.launch();
let failed = 0;
let passed = 0;

async function run(name, viewport, body) {
  const server = await serve();
  const context = await browser.newContext({ viewport: viewport ?? { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await body(page, server.base, errors);
    passed += 1;
    console.log(`  ${green('✔')} ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`  ${red('✘')} ${name}\n      ${red(String(error.message ?? error).split('\n')[0])}`);
  } finally {
    if (shots) await page.screenshot({ path: join(shots, `${name.replace(/[^a-z0-9-]+/gi, '-')}.png`) }).catch(() => undefined);
    await context.close();
    server.stop();
  }
}

// A scenario named on the command line can be a path or just its name.
const only = process.argv.slice(2).map((arg) => {
  const candidates = [resolve(arg), join(scenarios, basename(arg)), join(scenarios, `${basename(arg).replace(/\.browser\.mjs$/, '')}.browser.mjs`)];
  const found = candidates.find((path) => existsSync(path));
  if (!found) {
    console.error(red(`No such scenario: ${arg}. Scenarios live in ${scenarios}.`));
    process.exit(2);
  }
  return found;
});

if (!only.length) {
  console.log(dim('\nThe /tests/ page, with the DOM suites'));
  await run('tests-page', null, async (page, base) => {
    await page.goto(`${base}/tests/`);
    await page.waitForFunction(() => !/Running/.test(document.getElementById('summary').textContent), null, { timeout: 120_000 });
    const failures = await page.$$eval('.case.fail', (cases) => cases.map((item) => item.textContent.trim()));
    const summary = await page.$eval('#summary', (element) => element.textContent.trim());
    expect(failures.length === 0, `${summary}: ${failures.slice(0, 3).join('; ')}`);
  });
}

const files = only.length
  ? only
  : existsSync(scenarios)
    ? readdirSync(scenarios).filter((name) => name.endsWith('.browser.mjs')).sort().map((name) => join(scenarios, name))
    : [];
if (files.length) console.log(dim(`\nScenarios (${files.length})`));
for (const file of files) {
  const scenario = await import(pathToFileURL(file).href);
  await run(basename(file, '.browser.mjs'), scenario.viewport, async (page, base, errors) => {
    await page.goto(`${base}/`);
    await page.waitForSelector('#app');
    await scenario.default({ page, base, expect });
    expect(errors.length === 0, `the page threw: ${errors[0]}`);
  });
}

await browser.close();
console.log(failed === 0 ? green(`\n${passed} browser tests passed`) : red(`\n${failed} of ${passed + failed} browser tests failed`));
process.exit(failed === 0 ? 0 : 1);
