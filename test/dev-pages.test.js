import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';

// Pages in dev/ (such as the animations overview) are for developing only.
describe('dev pages', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('are served on this computer', async () => {
    const { default: app } = await import('../src/app.js');
    const res = await request(app).get('/dev/animations.html');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Animations');
  });

  it('are not served on the live site', async () => {
    vi.resetModules();
    vi.stubEnv('AWS_LAMBDA_FUNCTION_NAME', 'server');
    const { default: app } = await import('../src/app.js');
    const res = await request(app).get('/dev/animations.html');
    expect(res.status).toBe(404);
  });

  // The graphics page reads public/ each time, so it stays up to date by itself. These keep what it shows right.
  it('list every picture, with where it is used or may be built', async () => {
    const { default: app } = await import('../src/app.js');
    const { body } = await request(app).get('/dev/graphics.json');
    const by = Object.fromEntries(body.map(p => [p.file, p]));
    expect(by['santa.png'].usedIn).toContain('index.html');
    expect(by['santa-reveal-woman-shh.webp'].builtIn.map(b => b.name)).toContain('reveal.js');
    expect(by['santa-draw-woman.webp'].builtIn.map(b => b.name)).toContain('reveal.js');
    expect(by['og/2.jpg'].builtIn.map(b => b.name)).toContain('src/app.js');
  });

  it('every picture the code names in full exists', async () => {
    const { readdirSync, readFileSync, existsSync } = await import('fs');
    const missing = [];
    for (const f of readdirSync('public', { recursive: true }).filter(f => /\.(html|js|css|webmanifest)$/.test(f))) {
      const text = readFileSync(`public/${f}`, 'utf8');
      for (const [, path] of text.matchAll(/["'`(]\/([\w\-/.]+\.(?:png|webp|jpe?g|gif|svg|ico))["'`)?]/g)) {
        if (!existsSync(`public/${path}`)) missing.push(`${f}: /${path}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
