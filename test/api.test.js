import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';

describe('ReelCraft Cloud Studio API', () => {
  let server;
  let baseUrl;
  let tmpDir;

  before(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'reelcraft-test-'));
    const { app } = await createApp({ dataDir: tmpDir });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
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

  it('returns healthy status from GET /health', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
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

    // Record render
    const renderRes = await fetch(`${baseUrl}/api/projects/${project.id}/renders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ format: 'webm', resolution: '1080x1920', durationSec: 8.5 })
    });
    assert.equal(renderRes.status, 201);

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

  it('serves the studio frontend HTML at /', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /ReelCraft Cloud Studio/);
  });
});
