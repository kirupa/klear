export const viewport = { width: 1280, height: 420 };

export default async function ({ page, expect }) {
  // Open the Format menu in a short window.
  await page.waitForSelector('button.me-menu__button');
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button.me-menu__button')].find(b => b.textContent.trim() === 'Format');
    btn.click();
  });

  const info = await page.evaluate(() => {
    const list = document.querySelector('.me-menu__list:not(.me-menu__list--context)');
    // ensure it's the visible one
    const lists = [...document.querySelectorAll('.me-menu__list')].filter(l => !l.hidden);
    const l = lists[0];
    const items = [...l.querySelectorAll('li')];
    const last = items[items.length - 1];
    const lr = l.getBoundingClientRect();
    const ir = last ? last.getBoundingClientRect() : null;
    return {
      listBottom: lr.bottom,
      listTop: lr.top,
      innerHeight: window.innerHeight,
      scrollHeight: l.scrollHeight,
      clientHeight: l.clientHeight,
      lastBottom: ir ? ir.bottom : null,
      lastTop: ir ? ir.top : null,
    };
  });

  // Dropdown must not extend past the viewport bottom.
  expect(info.listBottom <= info.innerHeight + 2, `dropdown overflows viewport (bottom ${info.listBottom} > ${info.innerHeight})`);
  // It should scroll internally to reach the last item.
  // Scroll to bottom and confirm last item becomes visible within viewport.
  await page.evaluate(() => {
    const l = [...document.querySelectorAll('.me-menu__list')].filter(x => !x.hidden)[0];
    l.scrollTop = l.scrollHeight;
  });
  const after = await page.evaluate(() => {
    const l = [...document.querySelectorAll('.me-menu__list')].filter(x => !x.hidden)[0];
    const items = [...l.querySelectorAll('li')];
    const last = items[items.length - 1];
    const ir = last.getBoundingClientRect();
    return { lastBottom: ir.bottom, lastTop: ir.top, innerHeight: window.innerHeight, listTop: l.getBoundingClientRect().top };
  });
  expect(after.lastBottom <= after.innerHeight + 2, `last item not reachable (bottom ${after.lastBottom} > ${after.innerHeight})`);
  expect(after.lastTop >= after.listTop - 2, `last item not within list (top ${after.lastTop} < ${after.listTop})`);
}
