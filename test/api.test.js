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

    const { templates, productTemplates, models, gradePresets } = await tplRes.json();
    const { assets } = await assetRes.json();
    assert.ok(Array.isArray(templates) && templates.length > 0);
    assert.ok(Array.isArray(productTemplates) && productTemplates.length >= 4);
    assert.ok(Array.isArray(models) && models.length >= 4);
    assert.ok(gradePresets && typeof gradePresets === 'object');
    assert.ok(Array.isArray(assets) && assets.length >= 6);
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

  it('generates a product video from product photo, chosen model, template, and prompt', async () => {
    const createRes = await fetch(`${baseUrl}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Product Video Test' })
    });
    const { project } = await createRes.json();

    // Missing photo should return 400
    const badRes = await fetch(`${baseUrl}/api/projects/${project.id}/generate-product-video`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productName: 'Missing Photo' })
    });
    assert.equal(badRes.status, 400);

    // Valid product video with Aria model and Luxury Hero Reveal template
    const genRes = await fetch(`${baseUrl}/api/projects/${project.id}/generate-product-video`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productName: 'Botanical Glow Serum',
        productPhotoUrl: '/assets/samples/product-serum.jpg',
        priceBadge: '$68 · Limited',
        modelId: 'model-aria',
        templateId: 'prod-luxury-reveal',
        prompt: 'Warm golden-hour luxury skincare commercial highlighting botanical glow and smooth texture.'
      })
    });
    assert.equal(genRes.status, 200);
    const body = await genRes.json();
    assert.equal(body.summary.mode, 'product-video');
    assert.equal(body.summary.modelName, 'Aria Chen');
    assert.equal(body.summary.templateName, 'Luxury Hero Reveal');
    assert.equal(body.project.scenes.length, 4);
    assert.ok(body.project.scenes.some((s) => s.layout === 'product-stage'));
    assert.ok(body.project.scenes.some((s) => s.layout === 'split-showcase'));
    assert.ok(body.project.scenes.some((s) => s.overlayImageUrl === '/assets/samples/product-serum.jpg'));
    assert.ok(body.project.scenes.some((s) => s.mediaUrl === '/assets/models/aria-beauty.jpg'));

    // Flash drop template with Product Only mode (5 scenes)
    const flashRes = await fetch(`${baseUrl}/api/projects/${project.id}/generate-product-video`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productName: 'Obsidian Audio',
        productPhotoUrl: '/assets/samples/product-headphones.jpg',
        modelId: 'model-none',
        templateId: 'prod-flash-drop'
      })
    });
    assert.equal(flashRes.status, 200);
    const flashBody = await flashRes.json();
    assert.equal(flashBody.project.scenes.length, 5);
    assert.equal(flashBody.summary.modelName, 'Product Only');

    await fetch(`${baseUrl}/api/projects/${project.id}`, { method: 'DELETE' });
  });

  it('generates a complete video from a natural-language text description', async () => {
    const createRes = await fetch(`${baseUrl}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Text Prompt Test' })
    });
    const { project } = await createRes.json();

    // Empty prompt returns 400
    const badRes = await fetch(`${baseUrl}/api/projects/${project.id}/generate-from-prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: '   ' })
    });
    assert.equal(badRes.status, 400);

    // Rich widescreen noir prompt auto-detects 16:9, noir grade, cinema-drone audio
    const genRes = await fetch(`${baseUrl}/api/projects/${project.id}/generate-from-prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Direct a 16:9 widescreen monochrome noir film diary of rainy Tokyo lantern alleys with cinema subtitles and a deep drone score.',
        aspectRatio: 'auto',
        durationPreset: 'auto',
        stylePreset: 'auto'
      })
    });
    assert.equal(genRes.status, 200);
    const body = await genRes.json();
    assert.equal(body.summary.mode, 'text-to-video');
    assert.equal(body.project.aspectRatio, '16:9');
    assert.equal(body.project.grade.preset, 'noir');
    assert.equal(body.project.audio.track, 'cinema-drone');
    assert.equal(body.project.captions.style, 'cinema');
    assert.ok(body.project.scenes.length >= 4);
    assert.equal(body.project.scenes[0].mediaUrl, '/assets/samples/tokyo-rain.jpg');

    await fetch(`${baseUrl}/api/projects/${project.id}`, { method: 'DELETE' });
  });

  it('serves the studio frontend HTML and generated model/product assets', async () => {
    const [htmlRes, modelRes, prodRes] = await Promise.all([
      fetch(`${baseUrl}/`),
      fetch(`${baseUrl}/assets/models/aria-beauty.jpg`),
      fetch(`${baseUrl}/assets/samples/product-serum.jpg`)
    ]);
    assert.equal(htmlRes.status, 200);
    assert.equal(modelRes.status, 200);
    assert.equal(prodRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /ReelCraft Cloud Studio/);
    assert.match(html, /Generate Product Video/);
    assert.match(html, /Generate Video from Text/);
  });
});
