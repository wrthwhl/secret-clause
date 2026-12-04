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
});
