# Browser scenarios

Each `*.browser.mjs` file here is one scenario for `node Web/tests/browser.mjs`.
It exports a default async function that receives `{ page, base, expect }`,
with the Playwright `page` already on the editor, and throws when the app
misbehaves. `export const viewport = { width, height }` sets the window size
(1280x800 otherwise). Every scenario gets its own server and a fresh copy of
`Web/seed`, so it can create, type and save freely.

```js
export const viewport = { width: 375, height: 667 };

export default async function ({ page, expect }) {
  await page.getByRole('button', { name: 'New Document' }).first().click();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width <= 375, `the page scrolls sideways (${width}px wide)`);
}
```
