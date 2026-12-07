import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';
import { StudioStore } from '../server/store.js';
import { generateStoryboardFromScript } from '../server/storyboard.js';

describe('ReelCraft Cloud Studio API', () => {
  let server;
  let baseUrl;
  let tmpDir;
  let store;

  before(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'reelcraft-test-'));
    const created = await createApp({ dataDir: tmpDir, maxUploadStorageBytes: 1024 });
    store = created.store;
    await new Promise((resolve) => {
      server = created.app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('returns healthy status and security headers from GET /health', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'reelcraft-cloud-studio');
    assert.ok(body.stats.projects >= 1);
  });

  it('serves templates, grade presets, and built-in assets', async () => {
    const [tplRes, assetRes] = await Promise.all([
      fetch(`${baseUrl}/api/templates`),
      fetch(`${baseUrl}/api/assets`)
    ]);
    assert.equal(tplRes.status, 200);
    assert.equal(assetRes.status, 200);

    const { templates, gradePresets } = await tplRes.json();
    const { assets } = await assetRes.json();
    assert.ok(Array.isArray(templates) && templates.length > 0);
    assert.ok(gradePresets && typeof gradePresets === 'object');
    assert.ok(Array.isArray(assets) && assets.length > 0);
  });

  it('supports project CRUD, storyboard generation, and render history', async () => {
    // Create
    const createRes = await fetch(`${baseUrl}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test Reel', aspectRatio: '9:16' })
    });
    assert.equal(createRes.status, 201);
    const { project } = await createRes.json();
    assert.equal(project.name, 'Test Reel');

    // Generate storyboard
    const sbRes = await fetch(`${baseUrl}/api/projects/${project.id}/generate-storyboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        script: 'Morning light hits the studio.\nEvery frame tells a story.\nExport in seconds.',
        mood: 'cinematic'
      })
    });
    assert.equal(sbRes.status, 200);
    const sbBody = await sbRes.json();
    assert.equal(sbBody.summary.sceneCount, 3);

    // Record render (supports durationSec alias)
    const renderRes = await fetch(`${baseUrl}/api/projects/${project.id}/renders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ format: 'video/webm', resolution: '1080x1920', durationSec: 8.5 })
    });
    assert.equal(renderRes.status, 201);
    const { render } = await renderRes.json();
    assert.equal(render.duration, 8.5);
    assert.equal(render.resolution, '1080x1920');

    // Duplicate
    const dupRes = await fetch(`${baseUrl}/api/projects/${project.id}/duplicate`, {
      method: 'POST'
    });
    assert.equal(dupRes.status, 201);
    const { project: duplicate } = await dupRes.json();
    assert.notEqual(duplicate.id, project.id);

    // Delete both
    const del1 = await fetch(`${baseUrl}/api/projects/${project.id}`, { method: 'DELETE' });
    const del2 = await fetch(`${baseUrl}/api/projects/${duplicate.id}`, { method: 'DELETE' });
    assert.equal(del1.status, 200);
    assert.equal(del2.status, 200);
  });

  it('returns 404 JSON for unknown /api/* routes instead of SPA HTML', async () => {
    const res = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type') || '', /application\/json/);
    const body = await res.json();
    assert.match(body.error, /not found/i);
  });

  it('sanitizes project updates and render records against XSS and invalid types', async () => {
    const createRes = await fetch(`${baseUrl}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Sanitize Test' })
    });
    const { project } = await createRes.json();

    const putRes = await fetch(`${baseUrl}/api/projects/${project.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grade: 'corrupt-string',
        captions: 'invalid',
        audio: 'invalid',
        scenes: [
          {
            mediaType: 'image',
            mediaUrl: '" onerror="alert(1)',
            accentColor: 'javascript:alert(1)',
            overlayPosition: 'auto',
            duration: 999
          }
        ]
      })
    });
    assert.equal(putRes.status, 200);
    const { project: updated } = await putRes.json();
    assert.equal(updated.grade['0'], undefined);
    assert.equal(updated.scenes[0].mediaUrl, '');
    assert.equal(updated.scenes[0].mediaType, 'motion');
    assert.equal(updated.scenes[0].accentColor, '#e85d3f');
    assert.equal(updated.scenes[0].overlayPosition, 'auto');
    assert.equal(updated.scenes[0].duration, 20);

    const rndRes = await fetch(`${baseUrl}/api/projects/${project.id}/renders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resolution: '<img src=x onerror=alert(1)>',
        format: '<script>alert(1)</script>',
        duration: 12.3
      })
    });
    assert.equal(rndRes.status, 201);
    const { render } = await rndRes.json();
    assert.equal(render.resolution, '720x1280');
    assert.equal(render.format, 'video/webm');
    assert.equal(render.duration, 12.3);

    await fetch(`${baseUrl}/api/projects/${project.id}`, { method: 'DELETE' });
  });

  it('cycles through all 4 images in storyboard generation without skipping index 3', () => {
    const pool = ['/img/0.jpg', '/img/1.jpg', '/img/2.jpg', '/img/3.jpg'];
    const result = generateStoryboardFromScript({
      script: 'Beat 1\nBeat 2\nBeat 3\nBeat 4\nBeat 5\nBeat 6',
      availableImages: pool
    });
    const usedImages = new Set(result.scenes.filter((s) => s.mediaType === 'image').map((s) => s.mediaUrl));
    assert.equal(usedImages.has('/img/3.jpg'), true);
    assert.equal(result.scenes[3].mediaType, 'motion');
  });

  it('enforces upload MIME checks, storage quota cleanup, and reference cleanup on delete', async () => {
    // Reject unsupported MIME with 415
    const badForm = new FormData();
    badForm.append('file', new Blob(['<html>bad</html>'], { type: 'text/html' }), 'evil.html');
    const badRes = await fetch(`${baseUrl}/api/assets`, { method: 'POST', body: badForm });
    assert.equal(badRes.status, 415);

    // Reject file exceeding total storage quota (1024 bytes in test app) and clean up orphan file
    const bigForm = new FormData();
    bigForm.append('file', new Blob([new Uint8Array(1500)], { type: 'image/png' }), 'too-big.png');
    const bigRes = await fetch(`${baseUrl}/api/assets`, { method: 'POST', body: bigForm });
    assert.equal(bigRes.status, 413);
    const filesAfterQuotaFail = await fs.readdir(store.uploadsDir);
    assert.equal(filesAfterQuotaFail.length, 0);

    // Valid audio upload + attach to project + delete upload cleans project reference
    const okForm = new FormData();
    okForm.append('file', new Blob([new Uint8Array(256)], { type: 'audio/x-wav' }), 'loop.wav');
    const okRes = await fetch(`${baseUrl}/api/assets`, { method: 'POST', body: okForm });
    assert.equal(okRes.status, 201);
    const { asset } = await okRes.json();
    assert.equal(asset.type, 'audio');

    const projRes = await fetch(`${baseUrl}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Audio Ref Test' })
    });
    const { project } = await projRes.json();
    await fetch(`${baseUrl}/api/projects/${project.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audio: { track: 'custom', customUrl: asset.url, customName: asset.name }
      })
    });

    const delAssetRes = await fetch(`${baseUrl}/api/assets/${encodeURIComponent(asset.filename)}`, {
      method: 'DELETE'
    });
    assert.equal(delAssetRes.status, 200);

    const refetched = await (await fetch(`${baseUrl}/api/projects/${project.id}`)).json();
    assert.equal(refetched.project.audio.customUrl, null);
    assert.equal(refetched.project.audio.track, 'ambient-pulse');

    await fetch(`${baseUrl}/api/projects/${project.id}`, { method: 'DELETE' });
  });

  it('recovers StudioStore write queue after transient error and refuses to wipe corrupt DB', async () => {
    const isolatedDir = await fs.mkdtemp(path.join(os.tmpdir(), 'reelcraft-store-'));
    try {
      const s = new StudioStore(isolatedDir);
      await s.init();

      const originalDbFile = s.dbFile;
      const beforeCount = s.state.projects.length;
      s.dbFile = path.join(isolatedDir, 'missing-subdir', 'studio-db.json');

      // Failed create must reject AND roll back in-memory state
      await assert.rejects(() => s.createProject({ name: 'Should Rollback' }));
      assert.equal(s.state.projects.length, beforeCount);

      // Restoring valid path must succeed (write queue is not poisoned)
      s.dbFile = originalDbFile;
      const created = await s.createProject({ name: 'Recovered Project' });
      assert.equal(created.name, 'Recovered Project');
      assert.equal(s.state.projects.length, beforeCount + 1);

      // Corrupting DB file must cause init() to fail rather than silently overwriting user data
      await fs.writeFile(originalDbFile, '{corrupt json', 'utf8');
      const s2 = new StudioStore(isolatedDir);
      await assert.rejects(() => s2.init(), /Failed to load studio database/);
      const rawStillIntact = await fs.readFile(originalDbFile, 'utf8');
      assert.equal(rawStillIntact, '{corrupt json');
    } finally {
      await fs.rm(isolatedDir, { recursive: true, force: true });
    }
  });

  it('serves the studio frontend HTML at /', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /ReelCraft Cloud Studio/);
  });
});
