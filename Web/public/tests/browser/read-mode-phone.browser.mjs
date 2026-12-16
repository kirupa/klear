// Read mode on a phone, with a document the size of the ones it was built for:
// about 6,000 words, 25 pictures (both Markdown and sized <img> tags, most of
// them wider than the screen), long code lines and plenty of links. Nothing
// may push the page sideways, every picture has to fit the column, and the
// whole thing has to be reachable by scrolling.

export const viewport = { width: 390, height: 844 };

const WORDS = 'the factory reads each issue, checks what changed, and writes down why it made every call it made'.split(' ');

function paragraph(seed) {
  const words = [];
  for (let index = 0; index < 40; index += 1) words.push(WORDS[(seed + index * 7) % WORDS.length]);
  words[0] = words[0][0].toUpperCase() + words[0].slice(1);
  return `${words.join(' ')}, with [a link](https://example.com/${seed}) and \`some_code(${seed})\`.`;
}

/** Roughly 6,000 words in 36 sections, with a picture in 25 of them. */
function longDocument() {
  const parts = ['# A Long Document', ''];
  let pictures = 0;
  for (let section = 0; section < 36; section += 1) {
    parts.push(`## Section ${section + 1}`, '');
    for (let index = 0; index < 4; index += 1) parts.push(paragraph(section * 4 + index), '');
    if (pictures < 25 && section % 3 !== 2) {
      pictures += 1;
      parts.push(
        pictures % 2 === 0
          ? `<img src="https://images.test/${pictures}.svg" alt="Picture ${pictures}" width="1400" height="700">`
          : `![Picture ${pictures}](https://images.test/${pictures}.svg)`,
        ''
      );
    }
    if (section % 4 === 0) {
      parts.push('```js', `const line = '${'x'.repeat(160)}';`, 'console.log(line);', '```', '');
    }
  }
  return { source: parts.join('\n'), pictures };
}

export default async function ({ page, base, expect }) {
  const { source, pictures } = longDocument();
  const words = source.split(/\s+/).length;
  expect(words > 5_500, `the test document is only ${words} words`);

  await page.route('**/docs/long-read.md', (route) =>
    route.fulfill({ contentType: 'text/markdown; charset=utf-8', body: source })
  );
  await page.route('https://images.test/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="800"><rect width="1600" height="800" fill="#0798ff"/></svg>',
    })
  );

  await page.goto(`${base}/?read=long-read`);
  await page.waitForSelector('#richSurface .me-block');
  await page.waitForFunction(
    (count) => [...document.querySelectorAll('#richSurface .me-image img')].filter((img) => img.complete && img.naturalWidth > 0).length === count,
    pictures,
    { timeout: 15_000 }
  );

  const layout = await page.evaluate(() => {
    const pane = document.getElementById('richPane');
    const surface = document.getElementById('richSurface');
    const style = getComputedStyle(surface);
    const column = surface.getBoundingClientRect();
    const left = column.left + Number.parseFloat(style.paddingLeft);
    const right = column.right - Number.parseFloat(style.paddingRight);
    const images = [...surface.querySelectorAll('.me-image img')].map((img) => img.getBoundingClientRect());
    return {
      page: document.documentElement.scrollWidth,
      pane: pane.scrollWidth - pane.clientWidth,
      bar: document.querySelector('.me-reader-bar').scrollWidth,
      broken: surface.querySelectorAll('.me-image--broken').length,
      outside: images.filter((rect) => rect.left < left - 0.5 || rect.right > right + 0.5).length,
      narrowest: Math.min(...images.map((rect) => rect.width)),
      column: right - left,
    };
  });
  expect(layout.page <= 390, `the page is ${layout.page}px wide on a 390px screen`);
  expect(layout.pane <= 0, `the document scrolls sideways by ${layout.pane}px`);
  expect(layout.bar <= 390, `the bar is ${layout.bar}px wide`);
  expect(layout.broken === 0, `${layout.broken} pictures did not load`);
  expect(layout.outside === 0, `${layout.outside} pictures reach outside the ${layout.column}px column`);
  expect(layout.narrowest > layout.column * 0.9, `a picture wider than the screen was drawn ${layout.narrowest}px wide, not the column's ${layout.column}px`);

  // The end of the document is reachable, and sits above the bottom edge (WY-9).
  const end = await page.evaluate(() => {
    const pane = document.getElementById('richPane');
    pane.scrollTop = pane.scrollHeight;
    const last = [...document.querySelectorAll('#richSurface .me-block')].filter((block) => block.textContent.trim() !== '').pop();
    return { last: last.getBoundingClientRect().bottom, bottom: pane.getBoundingClientRect().bottom, scrolled: pane.scrollTop };
  });
  expect(end.scrolled > 10_000, `a ${words}-word document only scrolls ${end.scrolled}px`);
  expect(end.last <= end.bottom, `the last line is ${end.last - end.bottom}px under the bottom edge`);
}
