// Read mode when there is nothing to read: a name that is not one, a document
// that is not there, and a network that fails. Each says so where the document
// would have been, and none of them starts the editor or calls api.php.

export default async function ({ page, base, expect }) {
  await page.waitForLoadState('networkidle');
  const requests = [];
  page.on('request', (request) => requests.push(new URL(request.url())));

  async function opened(search) {
    await page.goto(`${base}/${search}`);
    await page.waitForSelector('.me-reader-message');
    await page.waitForLoadState('networkidle');
    return {
      message: await page.textContent('.me-reader-message'),
      surfaceShowing: await page.isVisible('#richSurface'),
      editable: await page.evaluate(() => [...document.querySelectorAll('*')].some((node) => node.isContentEditable)),
      title: await page.title(),
      retry: await page.isVisible('.me-reader-message button'),
    };
  }

  const missing = await opened('?read=no-such-document');
  expect(missing.message.includes('could not be found') && missing.message.includes('no-such-document'), `a missing document says "${missing.message}"`);
  expect(!missing.surfaceShowing && !missing.editable, 'a missing document still shows a surface');
  expect(missing.title === 'Klear', `the title is "${missing.title}"`);

  // Every one of these is refused before anything is fetched: the name is the
  // only thing between the address and a path on the server.
  for (const name of ['..%2Fapi', '..%2F..%2Fsrc%2FApi', 'Wren', 'wren.md', '%2Fetc%2Fpasswd', '']) {
    const before = requests.length;
    const invalid = await opened(`?read=${name}`);
    expect(invalid.message.includes('no document by that name'), `?read=${name} says "${invalid.message}"`);
    const fetched = requests.slice(before).filter((url) => url.pathname !== '/' && !/^\/(app|css|fonts)\/|^\/(hands\.css|icon\.svg)$/.test(url.pathname));
    expect(fetched.length === 0, `?read=${name} requested ${fetched.map((url) => url.pathname).join(', ')}`);
  }

  await page.route('**/docs/read-mode-test.md', (route) => route.abort());
  const offline = await opened('?read=read-mode-test');
  expect(offline.message.includes('could not be loaded') && offline.retry, `a failed fetch says "${offline.message}"`);
  await page.unroute('**/docs/read-mode-test.md');
  await Promise.all([page.waitForNavigation(), page.click('.me-reader-message button')]);
  await page.waitForSelector('#richSurface .me-block');
  expect((await page.title()) === 'Reading in Klear', 'Try Again did not open the document once it could be reached');

  const api = requests.filter((url) => url.pathname.endsWith('/api.php'));
  expect(api.length === 0, `read mode called ${api.map((url) => url.search).join(', ')}`);
}
