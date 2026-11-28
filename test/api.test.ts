import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createLogger } from '../src/core/logger.js';
import { JsonFileVideoRepository } from '../src/modules/videos/video.repository.js';
import { LocalMediaStorage } from '../src/storage/local-storage.js';

const BYTES = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));
let dir: string;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'vp-backend-'));
  const mediaRoot = path.join(dir, 'media');
  await mkdir(path.join(mediaRoot, 'videos'), { recursive: true });
  await writeFile(path.join(mediaRoot, 'videos', 'clip.mp4'), BYTES);
  await writeFile(path.join(dir, 'secret.txt'), 'outside the media root');
  const catalog = path.join(dir, 'catalog.json');
  const file = (key: string) => ({ type: 'file', key, mimeType: 'video/mp4' });
  await writeFile(
    catalog,
    JSON.stringify({
      videos: [
        { id: 'clip', title: 'Clip', source: file('videos/clip.mp4') },
        { id: 'missing', title: 'Missing', source: file('videos/nope.mp4') },
        { id: 'escape', title: 'Escape', source: file('../secret.txt') },
        {
          id: 'remote',
          title: 'Remote',
          source: { type: 'url', url: 'https://example.com/a.m3u8', mimeType: 'application/x-mpegURL' },
        },
      ],
    }),
  );
  const config = loadConfig({ NODE_ENV: 'test', MEDIA_ROOT: mediaRoot, CATALOG_FILE: catalog });
  app = createApp({
    config,
    logger: createLogger('silent'),
    storage: new LocalMediaStorage(config.mediaRoot),
    videoRepository: await JsonFileVideoRepository.load(config.catalogFile),
  });
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** Buffers a binary response body so bytes can be compared. */
const binary = (r: request.Test) =>
  r.buffer(true).parse((res, cb) => {
    const chunks: Buffer[] = [];
    res.on('data', (c: Buffer) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });

describe('catalog', () => {
  it('lists videos with absolute stream URLs', async () => {
    const res = await request(app).get('/api/v1/videos').expect(200);
    expect(res.body.total).toBe(4);
    const clip = res.body.data.find((v: { id: string }) => v.id === 'clip');
    expect(clip.streamUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/api\/v1\/videos\/clip\/stream$/);
    expect(clip.posterUrl).toBeNull();
    const remote = res.body.data.find((v: { id: string }) => v.id === 'remote');
    expect(remote.streamUrl).toBe('https://example.com/a.m3u8');
  });

  it('honours X-Forwarded-Proto behind a proxy', async () => {
    const res = await request(app).get('/api/v1/videos/clip').set('X-Forwarded-Proto', 'https').expect(200);
    expect(res.body.data.streamUrl.startsWith('https://')).toBe(true);
  });

  it('404s unknown videos and routes as JSON', async () => {
    const res = await request(app).get('/api/v1/videos/nope').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    await request(app).get('/nothing-here').expect(404);
  });
});

describe('streaming', () => {
  it('serves the full file with Accept-Ranges and CORS', async () => {
    const res = await binary(
      request(app).get('/api/v1/videos/clip/stream').set('Origin', 'http://localhost:4200'),
    ).expect(200);
    expect(res.headers['accept-ranges']).toBe('bytes');
    expect(res.headers['content-type']).toBe('video/mp4');
    expect(res.headers['content-length']).toBe('1000');
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(Buffer.compare(res.body as Buffer, BYTES)).toBe(0);
  });

  it('serves a byte range with 206', async () => {
    const res = await binary(
      request(app).get('/api/v1/videos/clip/stream').set('Range', 'bytes=100-199'),
    ).expect(206);
    expect(res.headers['content-range']).toBe('bytes 100-199/1000');
    expect(res.headers['content-length']).toBe('100');
    expect(Buffer.compare(res.body as Buffer, BYTES.subarray(100, 200))).toBe(0);
  });

  it('answers 416 for unsatisfiable ranges', async () => {
    const res = await request(app).get('/api/v1/videos/clip/stream').set('Range', 'bytes=5000-').expect(416);
    expect(res.headers['content-range']).toBe('bytes */1000');
  });

  it('supports HEAD without a body', async () => {
    const res = await request(app).head('/api/v1/videos/clip/stream').expect(200);
    expect(res.headers['content-length']).toBe('1000');
  });

  it('answers 304 when the ETag matches', async () => {
    const first = await request(app).head('/api/v1/videos/clip/stream');
    const etag = first.headers['etag'] as string;
    await request(app).get('/api/v1/videos/clip/stream').set('If-None-Match', etag).expect(304);
  });

  it('redirects external sources', async () => {
    const res = await request(app).get('/api/v1/videos/remote/stream').expect(302);
    expect(res.headers['location']).toBe('https://example.com/a.m3u8');
  });

  it('404s when the catalog points at a missing file', async () => {
    await request(app).get('/api/v1/videos/missing/stream').expect(404);
  });

  it('refuses keys that escape the media root', async () => {
    await request(app).get('/api/v1/videos/escape/stream').expect(400);
  });

  it('answers CORS preflight for Range requests', async () => {
    const res = await request(app)
      .options('/api/v1/videos/clip/stream')
      .set('Origin', 'http://localhost:4200')
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'range')
      .expect(204);
    expect(res.headers['access-control-allow-headers']).toMatch(/Range/);
  });
});

describe('health', () => {
  it('is ok', async () => {
    const res = await request(app).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
  });
});
