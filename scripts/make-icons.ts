/** Renders public/favicon.svg into the PNG icons iOS/Android need. Run: npm run icons */
import sharp from 'sharp';
import { readFileSync, mkdirSync } from 'node:fs';

const svg = readFileSync('public/favicon.svg');
mkdirSync('public/icons', { recursive: true });
const out: [string, number][] = [['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512]];
for (const [name, size] of out) await sharp(svg, { density: 300 }).resize(size, size).png().toFile(`public/icons/${name}.png`);
const inner = await sharp(svg, { density: 300 }).resize(410, 410).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#0d1a2b' } }).composite([{ input: inner, left: 51, top: 51 }]).png().toFile('public/icons/icon-maskable-512.png');
