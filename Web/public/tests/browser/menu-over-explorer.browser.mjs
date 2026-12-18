export const viewport = { width: 1280, height: 800 };

export default async function ({ page, expect }) {
  await page.getByRole('button', { name: 'New Document' }).first().click();
  await page.waitForSelector('button.me-menu__button');
  const click = (name) => page.evaluate((n) => {
    [...document.querySelectorAll('button.me-menu__button')].find(b => b.textContent.trim() === n).click();
  }, name);

  // Open the File Explorer from the View menu.
  await page.getByRole('button', { name: /Show File Explorer/ }).click();
  await page.waitForTimeout(500);
  const w = await page.evaluate(() => document.querySelector('.me-sidebar').getBoundingClientRect().width);
  expect(w > 100, `explorer did not open (width ${w})`);

  for (const name of ['File', 'Edit']) {
    await click(name);
    const r = await page.evaluate(() => {
      const l = [...document.querySelectorAll('.me-menu__list')].find(x => !x.hidden);
      const b = l.getBoundingClientRect();
      const sb = document.querySelector('.me-sidebar').getBoundingClientRect();
      const x = b.left + 20, y = sb.top + 20;
      const top = document.elementFromPoint(x, y);
      return { covered: !l.contains(top), overlaps: b.left < sb.right && b.bottom > sb.top, topClass: top && top.className };
    });
    expect(r.overlaps, `${name} menu should overlap the explorer for this check`);
    expect(!r.covered, `${name} menu is covered by the File Explorer (top element: ${r.topClass})`);
    await page.keyboard.press('Escape');
  }
}
