/** Team colours become the app accent, adjusted until they are readable on the current background. */
type RGB = [number, number, number];
export const rgb = (hex: string): RGB => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
};
export const lum = (c: RGB): number => {
  const [r, g, b] = c.map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: RGB, b: RGB): number => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const mix = (a: RGB, b: RGB, k: number): RGB => a.map((v, i) => Math.round(v + (b[i] - v) * k)) as RGB;
const sat = (c: RGB): number => Math.max(...c) - Math.min(...c);
/** Lightens or darkens a colour until it reaches the contrast ratio on the background. */
export function readable(c: RGB, bg: RGB, min = 4.6): RGB {
  const to: RGB = lum(bg) < 0.2 ? [255, 255, 255] : [0, 0, 0];
  for (let k = 0; k <= 1; k += 0.04) {
    const m = mix(c, to, k);
    if (contrast(m, bg) >= min) return m;
  }
  return to;
}
export const onColor = (hex: string): string => (contrast(rgb(hex), [255, 255, 255]) >= 3.6 ? '#ffffff' : '#0a0e14');
/** Of the two team colours, the one that works as a solid slab next to the other team. */
export const slabColor = (c1: string, c2: string, light: boolean): string => {
  const bg: RGB = light ? [255, 255, 255] : [20, 27, 37];
  return contrast(rgb(c1), bg) >= 1.35 || sat(rgb(c2)) < 25 ? c1 : c2;
};
export function applyTheme(light: boolean, c1?: string, c2?: string): void {
  const el = document.documentElement;
  el.classList.toggle('dark', !light);
  el.classList.toggle('html-light', light);
  const panel: RGB = light ? [241, 244, 248] : [31, 40, 54];
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', light ? '#e9edf2' : '#0a0e14');
  if (!c1 || !c2) {
    for (const k of ['--accent', '--accent2', '--fill', '--onfill']) el.style.removeProperty(k);
    return;
  }
  const a = rgb(c1);
  const b = rgb(c2);
  // a colourful colour beats black, white or grey
  const main = sat(a) >= 40 ? a : sat(b) >= 40 ? b : a;
  const acc = readable(main, panel);
  el.style.setProperty('--accent', acc.join(' '));
  el.style.setProperty('--accent2', readable(main === a ? b : a, panel).join(' '));
  // solid areas keep the true team colour whenever it stands out from the panel behind it
  const solid = readable(main, light ? [255, 255, 255] : [20, 27, 37], 2.1);
  el.style.setProperty('--fill', solid.join(' '));
  el.style.setProperty('--onfill', contrast(solid, [255, 255, 255]) >= 4 ? '255 255 255' : '6 14 24');
}
