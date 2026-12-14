export const viewport = { width: 1280, height: 420 };

export default async function ({ page, expect }) {
  const newDoc = page.getByRole('button', { name: 'New Document' });
  if (await newDoc.count()) await newDoc.first().click();
  await page.waitForTimeout(200);

  // On open the menu must not extend past the bottom of the window.
  await page.getByRole('button', { name: 'Format' }).click();
  await page.waitForTimeout(100);
  const opened = await page.evaluate(() => {
    const list = [...document.querySelectorAll('.me-menu__list')].find((l) => !l.hidden);
    const r = list.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, innerHeight: window.innerHeight, scrollY: window.scrollY };
  });
  expect(
    opened.bottom <= opened.innerHeight + 1,
    `Format menu extends past the window: bottom=${opened.bottom} innerHeight=${opened.innerHeight}`
  );
  expect(opened.scrollY === 0, `opening the menu scrolled the page (scrollY=${opened.scrollY})`);

  await page.keyboard.press('Escape');
  await page.waitForTimeout(50);

  // Bulleted List, Numbered List, Task List and Block Quote must each be
  // scrollable into view inside the menu (not by scrolling the whole page) and
  // clickable.
  for (const name of ['Bulleted List', 'Numbered List', 'Task List', 'Block Quote']) {
    await page.getByRole('button', { name: 'Format' }).click();
    await page.waitForTimeout(50);
    const item = page.getByRole('menuitem', { name });
    expect(await item.count() === 1, `missing menu item: ${name}`);
    await item.scrollIntoViewIfNeeded();
    await page.waitForTimeout(50);
    const box = await item.boundingBox();
    const state = await page.evaluate(() => ({
      innerHeight: window.innerHeight,
      scrollY: window.scrollY,
    }));
    expect(box !== null, `${name} has no bounding box`);
    expect(state.scrollY === 0, `${name} scrolled the page instead of the menu (scrollY=${state.scrollY})`);
    expect(
      box.y >= 0 && box.y + box.height <= state.innerHeight + 1,
      `${name} not reachable: y=${box.y} h=${box.height} vh=${state.innerHeight}`
    );
    await item.click({ timeout: 2000 });
    await page.waitForTimeout(50);
  }
}