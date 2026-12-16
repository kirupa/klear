// Read mode (?read=<name>, app/reader.js) on a desktop window: a document
// from docs/ opens in Klear's own rendering, cannot be changed by anything a
// reader can do, makes no api.php request, and its links go where they say.

export const viewport = { width: 1024, height: 420 };

const NAME = 'read-mode-test';
const TITLE = 'Reading in Klear';

export default async function ({ page, base, expect }) {
  // The runner opened the editor. The loader that now picks between the two
  // entry points must still start it, editable, when there is no ?read=.
  await page.waitForFunction(() => document.getElementById('richSurface').isContentEditable, null, { timeout: 10_000 });
  // Its own api.php calls finish first, so every request counted below is the reader's.
  await page.waitForLoadState('networkidle');

  const requests = [];
  page.on('request', (request) => requests.push(new URL(request.url())));
  await page.route('https://example.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>Outside</title><p>outside</p>' })
  );

  await page.goto(`${base}/?read=${NAME}`);
  await page.waitForSelector('#richSurface .me-block');
  await page.waitForLoadState('networkidle');

  // ── what it looks like ────────────────────────────────────────────────────
  expect((await page.title()) === TITLE, `the window title is "${await page.title()}", not the first heading`);
  const bar = await page.textContent('.me-reader-bar');
  expect(bar.includes('Read only') && bar.includes(TITLE), `the bar says "${bar}"`);
  for (const selector of ['#menubar', '#toolbar', '#sidebar', '#statusbar', '#critiqueRail', '#welcome', '#mobileBar', '#formatBar']) {
    expect(!(await page.isVisible(selector)), `${selector} is showing in read mode`);
  }
  const headings = await page.$$eval('#richSurface .me-h2', (blocks) => blocks.map((block) => block.dataset.anchor));
  expect(headings.includes('code-and-lists'), `headings are anchored as ${headings.join(', ')}`);
  expect((await page.$$('#richSurface .me-code-block')).length >= 2, 'the code block is drawn as one');

  // ── nothing changes it ────────────────────────────────────────────────────
  const editable = await page.evaluate(() =>
    [...document.querySelectorAll('*')].filter((node) => node.isContentEditable).length
  );
  expect(editable === 0, `${editable} elements are editable`);

  const before = await page.$eval('#richSurface', (surface) => surface.textContent);
  await page.click('#richSurface .me-block:nth-child(3)');
  await page.keyboard.type('typed');
  for (const key of ['Enter', 'Backspace', 'Delete', 'Tab', 'ControlOrMeta+b', 'ControlOrMeta+i', 'ControlOrMeta+k', 'ControlOrMeta+x', 'ControlOrMeta+z', 'ControlOrMeta+Shift+z', 'ControlOrMeta+v']) {
    await page.keyboard.press(key);
  }
  await page.keyboard.insertText('inserted');
  await page.evaluate(() => {
    const surface = document.getElementById('richSurface');
    const block = surface.children[2];
    getSelection().selectAllChildren(block);
    document.execCommand('insertText', false, 'commanded');
    document.execCommand('delete');
    for (const type of ['paste', 'drop']) {
      const data = new DataTransfer();
      data.setData('text/plain', type);
      const init = { bubbles: true, cancelable: true };
      block.dispatchEvent(type === 'paste'
        ? new ClipboardEvent('paste', { ...init, clipboardData: data })
        : new DragEvent('drop', { ...init, dataTransfer: data }));
    }
  });
  const after = await page.$eval('#richSurface', (surface) => surface.textContent);
  expect(after === before, 'the document changed after typing, shortcuts, paste or drop');

  // ── but it can be selected and copied ─────────────────────────────────────
  const copied = await page.evaluate(() => {
    const surface = document.getElementById('richSurface');
    const block = [...surface.children].find((candidate) => candidate.textContent.startsWith('An outside link'));
    getSelection().selectAllChildren(block);
    const data = new DataTransfer();
    surface.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: data }));
    return { plain: data.getData('text/plain'), markdown: data.getData('text/markdown'), html: data.getData('text/html') };
  });
  expect(copied.plain.startsWith('An outside link opens in a new tab.') && !copied.plain.includes(']('), `copied text is "${copied.plain}"`);
  expect(copied.markdown.includes('[outside link](https://example.com/outside)'), `copied Markdown is "${copied.markdown}"`);
  expect(copied.html.includes('href="https://example.com/outside"'), 'the HTML copy keeps the link');

  // Select All takes the document, not the bar with it.
  await page.keyboard.press('ControlOrMeta+a');
  const selected = await page.evaluate(() => getSelection().toString());
  expect(selected.includes('The End') && !selected.includes('Read only'), 'Select All reached outside the document');

  // ── links ─────────────────────────────────────────────────────────────────
  const outside = page.locator('#richSurface a.me-link', { hasText: 'outside link' });
  expect((await outside.getAttribute('target')) === '_blank', 'an outside link opens in a new tab');
  expect(((await outside.getAttribute('rel')) ?? '').includes('noopener'), 'an outside link is noopener');
  const [popup] = await Promise.all([page.context().waitForEvent('page'), outside.click()]);
  await popup.waitForLoadState();
  expect(popup.url() === 'https://example.com/outside', `the outside link opened ${popup.url()}`);
  expect(await popup.evaluate(() => window.opener === null), 'the new tab can reach back through window.opener');
  await popup.close();

  const sibling = page.locator('#richSurface a.me-link', { hasText: 'link to this document' });
  expect((await sibling.getAttribute('href')) === `?read=${NAME}`, 'a sibling .md link opens in the reader');
  expect((await sibling.getAttribute('target')) === null, 'and in the same tab');

  await page.$eval('#richPane', (pane) => { pane.scrollTop = 0; });
  await page.locator('#richSurface a.me-link', { hasText: 'link to a heading' }).click();
  const landed = await page.evaluate(() => {
    const pane = document.getElementById('richPane');
    const heading = document.querySelector('[data-anchor="code-and-lists"]');
    return { scrolled: pane.scrollTop, offset: heading.getBoundingClientRect().top - pane.getBoundingClientRect().top };
  });
  expect(landed.scrolled > 0 && Math.abs(landed.offset) < 4, `the heading link left the heading ${landed.offset}px from the top`);
  expect(page.url().endsWith(`?read=${NAME}#code-and-lists`), `the address is ${page.url()}`);

  // ── printing ──────────────────────────────────────────────────────────────
  await page.emulateMedia({ media: 'print' });
  const printed = await page.evaluate(() => ({
    bar: getComputedStyle(document.querySelector('.me-reader-bar')).display,
    root: getComputedStyle(document.documentElement).overflow,
    pane: getComputedStyle(document.getElementById('richPane')).overflow,
  }));
  await page.emulateMedia({ media: 'screen' });
  expect(printed.bar === 'none' && printed.root === 'visible' && printed.pane === 'visible', `print styles: ${JSON.stringify(printed)}`);

  // ── and nothing asked the server for anything ─────────────────────────────
  const api = requests.filter((url) => url.pathname.endsWith('/api.php'));
  expect(api.length === 0, `read mode called ${api.map((url) => url.search).join(', ')}`);
  expect(requests.some((url) => url.pathname === `/docs/${NAME}.md`), 'the document was not fetched from docs/');
  const editorModules = requests.filter((url) => /\/app\/(main|api|storage|live|document)\.js$/.test(url.pathname));
  expect(editorModules.length === 0, `read mode loaded ${editorModules.map((url) => url.pathname).join(', ')}`);
}
