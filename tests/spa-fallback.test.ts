import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import type { Express } from 'express';

let app: Express;
let tempDir: string;
let originalCwd: string;

beforeAll(async () => {
  originalCwd = process.cwd();
  tempDir = mkdtempSync(join(tmpdir(), 'gimnasio-spa-'));
  mkdirSync(join(tempDir, 'public'));
  writeFileSync(
    join(tempDir, 'public', 'index.html'),
    '<!doctype html><html><body><div id="root"></div></body></html>',
  );
  writeFileSync(join(tempDir, 'public', 'sw.js'), 'self.addEventListener("fetch", () => {});');
  writeFileSync(join(tempDir, 'public', 'manifest.webmanifest'), '{"name":"Herrt Fit"}');
  process.chdir(tempDir);
  const { createApp } = await import('../src/server/app');
  app = createApp();
});

afterAll(() => {
  process.chdir(originalCwd);
  rmSync(tempDir, { recursive: true, force: true });
});

describe('fallback SPA', () => {
  it('sirve index.html sin cache para rutas de UI', async () => {
    const response = await request(app).get('/planes').set('Accept', 'text/html').expect(200);

    expect(response.headers['content-type']).toContain('text/html');
    expect(response.headers['cache-control']).toContain('no-store');
    expect(response.text).toContain('id="root"');
  });

  it('devuelve 404 para un asset inexistente en vez de index.html', async () => {
    const response = await request(app).get('/assets/no-existe.js').set('Accept', '*/*');

    expect(response.status).toBe(404);
    expect(response.text).not.toContain('id="root"');
  });

  it('no sirve index.html a peticiones que no aceptan HTML', async () => {
    const response = await request(app).get('/planes').set('Accept', 'application/json');

    expect(response.status).toBe(404);
  });

  it('sirve service worker y manifest sin cache larga', async () => {
    const sw = await request(app).get('/sw.js').expect(200);
    expect(sw.headers['cache-control']).toBe('no-cache');

    const manifest = await request(app).get('/manifest.webmanifest').expect(200);
    expect(manifest.headers['cache-control']).toBe('no-cache');
  });
});
