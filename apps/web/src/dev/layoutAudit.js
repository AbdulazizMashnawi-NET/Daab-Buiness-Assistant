// Paste into the browser console (or run via a test harness) on any screen to list:
//  - clipped text: an element whose content is wider/taller than its box while it hides overflow,
//  - overlapping text: two visible text boxes that intersect,
//  - low contrast: text whose colour against its effective background is below 4.5:1 (3:1 for ≥24px or ≥18.66px bold).
// Returns { clipped, overlaps, lowContrast } with a short selector-like label for each hit.
(() => {
  const label = (el) =>
    `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} «${(el.textContent || '').trim().slice(0, 40)}»`;
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    // Screen-reader-only text (1×1px, clipped) is intentionally invisible, so skip it.
    return r.width > 1 && r.height > 1 && cs.visibility !== 'hidden' && cs.opacity !== '0' && !el.closest('.sr-only');
  };
  const textEls = [...document.body.querySelectorAll('*')].filter(
    (el) => visible(el) && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()),
  );

  const clipped = textEls
    .filter((el) => {
      const cs = getComputedStyle(el);
      const hides = /hidden|clip/.test(cs.overflowX + cs.overflowY) || cs.textOverflow === 'ellipsis';
      return hides && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
    })
    .map(label);

  const rects = textEls.map((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return { el, r: range.getBoundingClientRect() };
  });
  const overlaps = [];
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const ix = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const iy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (ix > 2 && iy > 2) overlaps.push(`${label(a.el)} ⟂ ${label(b.el)}`);
    }
  }

  const toRgb = (c) => {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const lum = ([r, g, b]) =>
    [r, g, b]
      .map((v) => v / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const bgOf = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const c = toRgb(getComputedStyle(n).backgroundColor);
      if (c[3] > 0.5) return c;
    }
    return toRgb(getComputedStyle(document.body).backgroundColor);
  };
  const lowContrast = [];
  for (const el of textEls) {
    const cs = getComputedStyle(el);
    if (el.closest('button:disabled, [aria-disabled="true"]')) continue;
    const fg = toRgb(cs.color);
    const bg = bgOf(el);
    const [l1, l2] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    const ratio = (l1 + 0.05) / (l2 + 0.05);
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) lowContrast.push(`${label(el)} ${ratio.toFixed(2)}:1`);
  }
  // Placeholders aren't text nodes, so measure them separately against the input's content box.
  const ctx2 = document.createElement('canvas').getContext('2d');
  for (const input of document.querySelectorAll('input[placeholder]')) {
    if (!visible(input) || input.value) continue;
    const cs = getComputedStyle(input);
    ctx2.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const box = input.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (ctx2.measureText(input.placeholder).width > box + 1) clipped.push(`placeholder «${input.placeholder}»`);
  }
  // Content spilling outside its card: any visible descendant of a <section> whose box leaves the section.
  const spills = [];
  for (const section of document.querySelectorAll('section')) {
    if (!visible(section)) continue;
    const sr = section.getBoundingClientRect();
    for (const el of section.querySelectorAll('*')) {
      if (!visible(el) || getComputedStyle(el).position === 'absolute') continue;
      const r = el.getBoundingClientRect();
      if (r.left < sr.left - 1 || r.right > sr.right + 1) {
        spills.push(`${label(el)} leaves ${label(section).slice(0, 40)}`);
        break;
      }
    }
  }
  return { clipped, overlaps, lowContrast, spills, textCount: textEls.length };
})();
