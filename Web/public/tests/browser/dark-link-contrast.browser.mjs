// Links must be readable (4.5:1) in every dark theme, on every surface.

export default async function ({ page, expect }) {
  const colors = ['blue', 'yellow', 'pink', 'green', 'purple', 'pico8', 'black', 'brown'];
  const rows = await page.evaluate((colors) => {
    const px = (css) => {
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#000';
      g.fillRect(0, 0, 1, 1);
      g.fillStyle = css;
      g.fillRect(0, 0, 1, 1);
      return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const lum = ([r, g, b]) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a, b) => {
      const [x, y] = [lum(px(a)), lum(px(b))].sort((m, n) => n - m);
      return (x + 0.05) / (y + 0.05);
    };
    const root = document.documentElement;
    const link = document.createElement('span');
    link.className = 'me-link';
    link.textContent = 'link';
    document.body.appendChild(link);
    const out = [];
    for (const color of colors) {
      root.setAttribute('data-theme-color', color);
      root.setAttribute('data-appearance', 'dark');
      const fg = getComputedStyle(link).color;
      const cs = getComputedStyle(root);
      for (const role of ['page-background', 'canvas-background', 'sidebar-background']) {
        const bg = cs.getPropertyValue('--me-' + role).trim();
        out.push({ color, role, ratio: ratio(fg, bg) });
      }
    }
    link.remove();
    return out;
  }, colors);
  for (const r of rows) {
    expect(r.ratio >= 4.5, `${r.color} dark link on ${r.role}: ${r.ratio.toFixed(2)}:1`);
  }
}
