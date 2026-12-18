export default async function ({ page, expect }) {
  const texts = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[role="menubar"] [role="menuitem"], [role="menubar"] button'))
      .map((e) => (e.textContent || '').trim()));
  expect(!texts.includes('Veiw'), `menubar has misspelled "Veiw": ${JSON.stringify(texts)}`);
  expect(texts.includes('View'), `menubar has no "View" menu: ${JSON.stringify(texts)}`);
}
