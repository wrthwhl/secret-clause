// Renders the link-preview images (public/og/1-5.png) and the homescreen icon with headless Chrome.
// Run: node scripts/og/make.mjs   (needs Google Chrome; Santa is Google's Noto emoji, Apache 2.0)
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const tmp = mkdtempSync(join(tmpdir(), 'og-'));
function shoot(html, out, w, h) {
  const file = join(tmp, 'page.html');
  writeFileSync(file, html);
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--window-size=${w},${h}`,
    '--virtual-time-budget=4000', `--screenshot=${out}`, `file://${file}`], { stdio: 'ignore' });
}
const render = (n, html) => shoot(html, `public/og/${n}.png`, 1200, 630);
const santa = 'data:image/svg+xml;base64,' + readFileSync(new URL('santa.svg', import.meta.url)).toString('base64');
const copy = [
  ['Zettel ziehen war gestern.', 'Wichteln. Einfach, schnell, geheim.'],
  ['So wichtelt man heute.', 'Einfach, schnell, geheim.'],
  ['Ohne Zettel, ohne Hut.', 'Wichteln. Einfach, schnell, geheim.'],
  ['Kein Papier.<br>Kein Schummeln.<br>Kein Verplappern.', 'Wichteln. Einfach, schnell, geheim.'],
  ['Wichteln ohne Zettelchaos.', 'Einfach, schnell, geheim.'],
];
copy.forEach(([big, sub], i) => render(i + 1, `<!DOCTYPE html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700&family=Inter:wght@500;600&display=swap" rel="stylesheet">
<style>html,body{margin:0;width:1200px;height:630px;overflow:hidden}
body{background:#FAFAF8;font-family:Inter,sans-serif;display:flex;align-items:center;justify-content:center;position:relative}
.band{position:absolute;inset:0;border:18px solid #2D5A3D}.inner{position:absolute;inset:18px;border:3px solid #B5862A;margin:14px}
.row{display:flex;align-items:center;gap:56px;position:relative;padding:0 90px}
.brand{font-family:'Playfair Display',serif;color:#2D5A3D;font-size:40px;margin:0 0 18px}
h1{font-family:'Playfair Display',serif;color:#1A1A18;font-size:68px;line-height:1.08;margin:0}
p{color:#6B6960;font-size:34px;margin:24px 0 0}</style></head><body>
<div class="band"></div><div class="inner"></div>
<div class="row"><img src="${santa}" width="230"><div>
<div class="brand">Secret Clause</div><h1>${big}</h1><p>${sub}</p></div></div></body></html>`));

shoot(`<html><body style="margin:0;width:180px;height:180px;background:#2D5A3D;display:flex;align-items:center;justify-content:center"><img src="${santa}" width="136"></body></html>`,
  'public/apple-touch-icon.png', 180, 180);
