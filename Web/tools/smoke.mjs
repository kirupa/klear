// Smoke test against a real deployment, run by Vercel CI before a production
// deployment is promoted (see turbo.json and the project's Deployment Checks).
//
// Vercel CI sets VERCEL_DEPLOYMENT_URLS to {"klear": "<hostname>"} and signs
// requests to that host, so this works through Deployment Protection too.
//
//     VERCEL_DEPLOYMENT_URLS='{"klear":"klear.kirupa.com"}' npm run smoke -w Web

const urls = JSON.parse(process.env.VERCEL_DEPLOYMENT_URLS || '{}');
const host = urls.klear || Object.values(urls)[0];
if (!host) throw new Error('VERCEL_DEPLOYMENT_URLS has no deployment to test.');
const base = `https://${host}`;

const failures = [];
async function check(path, test) {
  const response = await fetch(`${base}${path}`, { redirect: 'follow' });
  const body = await response.text();
  const problem = response.ok ? test(body) : `HTTP ${response.status}`;
  console.log(`${problem ? '✘' : '✔'} ${path}${problem ? ` — ${problem}` : ''}`);
  if (problem) failures.push(`${path}: ${problem}`);
  return body;
}

await check('/', (html) => {
  for (const id of ['app', 'richSurface', 'welcome', 'alertLayer']) {
    if (!html.includes(`id="${id}"`)) return `the page is missing #${id}`;
  }
  if (!html.includes('<title>Klear</title>')) return 'the page title is not Klear';
  return html.includes('<?') ? 'the page still contains PHP' : '';
});
await check('/app/main.js', (js) => (js.includes('import') ? '' : 'main.js has no imports'));
await check('/app/reader.js', (js) => (js.includes('import') ? '' : 'reader.js has no imports'));
await check('/app/ui/welcome.js', (js) => (js.includes('MARK') ? '' : 'welcome.js has no MARK'));
await check('/version.json', (text) => {
  const { commit } = JSON.parse(text);
  const expected = process.env.VERCEL_GIT_COMMIT_SHA;
  return expected && commit && commit !== expected ? `serves ${commit}, expected ${expected}` : '';
});

if (failures.length) {
  console.error(`\n${failures.length} smoke check(s) failed against ${base}`);
  process.exit(1);
}
console.log(`\nAll smoke checks passed against ${base}`);
