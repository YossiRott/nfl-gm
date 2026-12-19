/** Share card: a 1080x1350 picture drawn on a canvas, fully offline. */
import type { TLite } from '@/worker/views';
import { onColor } from './theme';
import { t } from '@/i18n/en';
import { share } from '@/store/careers';

export interface CardData { title: string; big: string; sub: string; lines: string[]; team: TLite; opp?: TLite; foot: string }
const img = (src: string): Promise<HTMLImageElement | null> => new Promise((r) => {
  const i = new Image();
  i.onload = () => r(i);
  i.onerror = () => r(null);
  i.src = src;
});
export async function shareCard(d: CardData): Promise<void> {
  const W = 1080;
  const H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d')!;
  await Promise.all(['800 100px "Barlow Condensed"', '700 60px "Barlow Condensed"', '500 40px Inter'].map((f) => document.fonts.load(f)));
  const on = onColor(d.team.c1);
  x.fillStyle = '#0a0e14';
  x.fillRect(0, 0, W, H);
  // the same diagonal slab as the score bug
  x.fillStyle = d.team.c1;
  x.beginPath();
  x.moveTo(0, 0);
  x.lineTo(W, 0);
  x.lineTo(W, 560);
  x.lineTo(0, 700);
  x.fill();
  x.fillStyle = d.team.c2;
  x.beginPath();
  x.moveTo(0, 700);
  x.lineTo(W, 560);
  x.lineTo(W, 578);
  x.lineTo(0, 718);
  x.fill();
  const fit = (s: string, w: number, size: number, font: (n: number) => string): void => {
    let n = size;
    x.font = font(n);
    while (x.measureText(s).width > w && n > 24) x.font = font((n -= 4));
  };
  x.fillStyle = on;
  x.textBaseline = 'alphabetic';
  fit(d.title, W - 130, 84, (n) => `700 ${n}px "Barlow Condensed"`);
  x.fillText(d.title, 64, 130);
  const pics = await Promise.all([d.team, d.opp].map((q) => (q ? img(`./logos/${q.abbr}.png`) : null)));
  if (pics[0]) x.drawImage(pics[0], 64, 180, d.opp ? 300 : 360, d.opp ? 300 : 360);
  if (pics[1]) x.drawImage(pics[1], W - 364, 180, 300, 300);
  if (!d.opp) {
    fit(d.big, 560, 230, (n) => `800 ${n}px "Barlow Condensed"`);
    x.fillText(d.big, 470, 420);
  }
  x.fillStyle = '#ecf1f8';
  let y = 860;
  if (d.opp) {
    fit(d.big, W - 128, 250, (n) => `800 ${n}px "Barlow Condensed"`);
    x.fillText(d.big, 64, 900);
    y = 980;
  }
  fit(d.sub, W - 128, 60, (n) => `700 ${n}px "Barlow Condensed"`);
  x.fillText(d.sub, 64, y);
  x.fillStyle = '#aab7c9';
  d.lines.slice(0, 4).forEach((l, i) => {
    fit(l, W - 128, 40, (n) => `500 ${n}px Inter`);
    x.fillText(l, 64, y + 80 + i * 62);
  });
  x.font = '500 30px Inter';
  x.fillText(d.foot, 64, H - 56);
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  if (b) await share(new File([b], 'nfl-gm.png', { type: 'image/png' }));
}
export const footer = (coach: string): string => t('Coach {n}, NFL GM', { n: coach });
