// Builds the static front end that Vercel serves at https://klear.kirupa.com/.
//
//     node Web/tools/build-static.mjs            writes Web/dist/
//
// Vercel runs no PHP, and the documents live on the PHP host anyway, so the
// split is: Vercel serves the page and its assets, and `vercel.json` proxies
// every `api.php` request to the PHP install. The client already talks to a
// relative `api.php`, so nothing in app/ knows which host answered.
//
// index.php is the one source for the page. It is rendered here rather than
// copied into a second index.html, because two copies of the markup would be
// two places to forget an edit. Its PHP is a handful of known expressions; each
// is replaced by exactly what it prints when there is no startup error and no
// versioned asset tree, and the build fails if any PHP is left over, so a new
// expression in index.php stops the build instead of shipping as literal text.

import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(web, 'public');
const output = join(web, 'dist');

// What the page loads. index.php and api.php are PHP; tests/ is never deployed
// (WS-3), and a file that is not listed here cannot reach the host by accident.
// docs/ holds the documents `?read=<name>` opens (WO-1): plain Markdown that
// ships with the app, so reading one needs no account and no workspace.
const served = ['app', 'css', 'docs', 'fonts', 'hands.css', 'icon.svg'];

function replaceOnce(text, pattern, replacement, what) {
  const matches = text.match(new RegExp(pattern.source, pattern.flags.replace('g', '') + 'g'));
  if (!matches || matches.length !== 1) {
    throw new Error(`index.php: expected one ${what}, found ${matches ? matches.length : 0}.`);
  }
  return text.replace(pattern, replacement);
}

function filesUnder(path) {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).sort().flatMap((name) => filesUnder(join(path, name)));
}

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
for (const name of served) {
  cpSync(join(source, name), join(output, name), { recursive: true });
}

// hands.css sits outside the asset tree (see index.php), so it is the one URL a
// stale browser cache could pin; version it by the content of everything served.
const digest = createHash('sha256');
for (const file of filesUnder(output)) {
  digest.update(relative(output, file)).update('\0').update(readFileSync(file));
}
const version = digest.digest('hex').slice(0, 12);

let page = readFileSync(join(source, 'index.php'), 'utf8');
page = replaceOnce(page, /^<\?php[\s\S]*?\?>(?=<!DOCTYPE html>)/, '', 'leading PHP block');
page = page.replace(
  /<\?= htmlspecialchars\(\$asset\('([^']+)'\), ENT_QUOTES\) \?>/g,
  (_, path) => path,
);
page = replaceOnce(
  page,
  /hands\.css\?v=<\?= [^\n]*? \?>(?=\")/,
  `hands.css?v=${version}`,
  'hands.css version',
);
page = replaceOnce(
  page,
  /<\?php if \(\$startupError !== null\): \?>[\s\S]*?<\?php else: \?>\n/,
  '',
  'startup error branch',
);
page = replaceOnce(page, /<\?php endif; \?>\n/, '', 'endif');
// The explorer writes the workspace's name here from the first tree response.
page = replaceOnce(
  page,
  /<\?= htmlspecialchars\(\$workspaceName, ENT_QUOTES\) \?>/,
  '',
  'workspace name',
);

if (page.includes('<?')) {
  const line = page.slice(0, page.indexOf('<?')).split('\n').length;
  throw new Error(`index.php: unhandled PHP at line ${line} of the rendered page. Teach build-static.mjs what it prints.`);
}
for (const id of ['app', 'richSurface', 'welcome', 'alertLayer']) {
  if (!page.includes(`id="${id}"`)) throw new Error(`Rendered page is missing #${id}.`);
}

writeFileSync(join(output, 'index.html'), page);
// Which commit this build is, so anyone can ask a deployment what it serves
// (Wren checks it to know a change is live, and the smoke test checks it too).
writeFileSync(
  join(output, 'version.json'),
  `${JSON.stringify({ commit: process.env.VERCEL_GIT_COMMIT_SHA || null, version }, null, 2)}\n`,
);
console.log(`Wrote ${relative(process.cwd(), output) || output} (${filesUnder(output).length} files, v=${version}).`);
