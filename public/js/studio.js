import { api } from './api.js';
import { StudioAudioEngine } from './audio.js';
import { ReelRenderer } from './renderer.js';

const PX_PER_SEC = 58;

const $ = (id) => document.getElementById(id);

const state = {
  project: null,
  projects: [],
  assets: [],
  templates: [],
  productTemplates: [],
  models: [],
  gradePresets: {},
  genMode: 'product',
  selectedProductPhoto: {
    url: '/assets/samples/product-serum.jpg',
    name: 'Amber Glass Botanical Serum'
  },
  selectedModelId: 'model-aria',
  customModel: null,
  selectedProductTemplateId: 'prod-luxury-reveal',
  selectedSceneId: null,
  currentTime: 0,
  isPlaying: false,
  loop: true,
  isExporting: false,
  saveTimer: null,
  lastTickWall: 0
};

const canvas = $('previewCanvas');
const renderer = new ReelRenderer(canvas);
const audio = new StudioAudioEngine();

function formatTimecode(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe % 1) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function getTotalDuration() {
  if (!state.project?.scenes?.length) return 0;
  return state.project.scenes.reduce((sum, s) => sum + (Number(s.duration) || 3), 0);
}

function getSceneById(id) {
  return state.project?.scenes?.find((s) => s.id === id) || state.project?.scenes?.[0] || null;
}

function getSceneStartTime(sceneId) {
  let cursor = 0;
  for (const s of state.project?.scenes || []) {
    if (s.id === sceneId) return cursor;
    cursor += Number(s.duration) || 3;
  }
  return 0;
}

function toast(message) {
  const host = $('toastHost');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3200);
}

function setSaveStatus(statusText, cls) {
  const chip = $('saveStatus');
  chip.textContent = statusText;
  chip.className = `status-chip ${cls || ''}`;
}

function scheduleSave() {
  if (!state.project) return;
  setSaveStatus('Saving...', 'saving');
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(async () => {
    try {
      const { project } = await api.saveProject(state.project.id, state.project);
      state.project.updatedAt = project.updatedAt;
      setSaveStatus('Synced', 'saved');
    } catch (err) {
      setSaveStatus('Sync Error', '');
      toast(`Save failed: ${err.message}`);
    }
  }, 420);
}

function selectScene(sceneId, seekToScene = false) {
  const scene = getSceneById(sceneId);
  if (!scene) return;
  state.selectedSceneId = scene.id;
  if (seekToScene) {
    state.currentTime = getSceneStartTime(scene.id) + 0.05;
  }
  renderInspector();
  renderTimeline();
  drawCurrentFrame();
}

function drawCurrentFrame() {
  if (!state.project) return;
  const info = renderer.renderFrame(state.project, state.currentTime);
  const total = info.totalDuration || getTotalDuration();
  $('timecodeDisplay').textContent = formatTimecode(state.currentTime);
  $('durationDisplay').textContent = formatTimecode(total);
  $('sceneIndicator').textContent = `Scene ${info.index + 1} / ${state.project.scenes.length}`;
  updatePlayheadPosition();
}

function updatePlayheadPosition() {
  const ph = $('playhead');
  if (!ph) return;
  ph.style.transform = `translateX(${Math.round(state.currentTime * PX_PER_SEC)}px)`;
}

function setPlaying(playing) {
  if (state.isExporting) return;
  state.isPlaying = playing;
  $('iconPlay').classList.toggle('hidden', playing);
  $('iconPause').classList.toggle('hidden', !playing);

  if (playing) {
    const total = getTotalDuration();
    if (state.currentTime >= total - 0.05) {
      state.currentTime = 0;
    }
    state.lastTickWall = performance.now();
    audio.setVolume(state.project?.audio?.volume ?? 0.72);
    audio.start(state.project?.audio?.track || 'none', state.currentTime);
    requestAnimationFrame(playbackLoop);
  } else {
    audio.stop();
  }
}

function playbackLoop(now) {
  if (!state.isPlaying || !state.project) return;
  const dt = Math.min(0.1, (now - state.lastTickWall) / 1000);
  state.lastTickWall = now;
  const total = getTotalDuration();
  state.currentTime += dt;

  if (state.currentTime >= total) {
    if (state.loop) {
      state.currentTime = 0;
      audio.start(state.project.audio?.track || 'none', 0);
    } else {
      state.currentTime = total;
      drawCurrentFrame();
      setPlaying(false);
      return;
    }
  }

  audio.applyPlaybackEnvelope(state.currentTime, total, state.project.audio?.fadeOut ?? 1.2);
  const info = renderer.renderFrame(state.project, state.currentTime);
  $('timecodeDisplay').textContent = formatTimecode(state.currentTime);
  $('sceneIndicator').textContent = `Scene ${info.index + 1} / ${state.project.scenes.length}`;
  updatePlayheadPosition();

  if (info.scene && info.scene.id !== state.selectedSceneId) {
    state.selectedSceneId = info.scene.id;
    renderInspector();
    highlightSelectedTimelineClip();
  }

  requestAnimationFrame(playbackLoop);
}

function highlightSelectedTimelineClip() {
  document.querySelectorAll('.scene-clip').forEach((el) => {
    el.classList.toggle('selected', el.dataset.sceneId === state.selectedSceneId);
  });
}

function applyAspectRatioUI() {
  const ratio = state.project?.aspectRatio || '9:16';
  const dim = renderer.resizeForAspect(ratio);
  $('resolutionLabel').textContent = dim.label;
  const frame = $('canvasFrame');
  frame.className = `canvas-frame ratio-${ratio.replace(':', '-')}`;

  document.querySelectorAll('[data-ratio]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.ratio === ratio);
  });
  document.querySelectorAll('[data-fps]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.fps) === Number(state.project?.fps || 30));
  });
}

function renderAssets() {
  const grid = $('assetGrid');
  $('assetCount').textContent = String(state.assets.length);
  grid.innerHTML = '';

  state.assets.forEach((asset) => {
    const card = document.createElement('div');
    card.className = 'asset-card';
    card.title = `Click to apply "${asset.name}" to selected scene`;

    if (asset.type === 'image') {
      const img = document.createElement('img');
      img.className = 'asset-thumb';
      img.src = asset.url;
      img.alt = asset.name;
      img.loading = 'lazy';
      card.appendChild(img);
    } else if (asset.type === 'video') {
      const vid = document.createElement('video');
      vid.className = 'asset-thumb';
      vid.src = asset.url;
      vid.muted = true;
      card.appendChild(vid);
    } else {
      const badge = document.createElement('div');
      badge.className = 'asset-audio-thumb';
      badge.textContent = 'AUDIO TRACK';
      card.appendChild(badge);
    }

    const meta = document.createElement('div');
    meta.className = 'asset-meta';
    meta.innerHTML = `<span class="asset-name"></span><span class="asset-sub"></span>`;
    meta.querySelector('.asset-name').textContent = asset.name;
    meta.querySelector('.asset-sub').textContent = asset.category || asset.type;
    card.appendChild(meta);

    if (asset.type !== 'audio') {
      const addBtn = document.createElement('button');
      addBtn.className = 'asset-add-btn';
      addBtn.type = 'button';
      addBtn.textContent = '+ Scene';
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        addNewSceneFromAsset(asset);
      });
      card.appendChild(addBtn);
    }

    card.addEventListener('click', () => {
      if (asset.type === 'audio') {
        toast('Audio uploaded. Score controls are in the Mix & Type tab.');
        return;
      }
      const scene = getSceneById(state.selectedSceneId);
      if (!scene) return;
      scene.mediaType = asset.type;
      scene.mediaUrl = asset.url;
      renderer.preloadProjectMedia(state.project);
      renderTimeline();
      drawCurrentFrame();
      scheduleSave();
      toast(`Applied "${asset.name}" to ${scene.title}`);
    });

    grid.appendChild(card);
  });
}

function renderTemplates() {
  const list = $('templateList');
  list.innerHTML = '';
  state.templates.forEach((tpl) => {
    const card = document.createElement('div');
    card.className = 'template-card';
    card.innerHTML = `
      <div class="template-top">
        <span class="template-title"></span>
        <span class="template-badge"></span>
      </div>
      <p class="template-desc"></p>
      <button class="btn btn-secondary btn-sm" type="button">Use Template</button>
    `;
    card.querySelector('.template-title').textContent = tpl.name;
    card.querySelector('.template-badge').textContent = `${tpl.aspectRatio} · ${tpl.durationLabel}`;
    card.querySelector('.template-desc').textContent = tpl.description;
    card.querySelector('button').addEventListener('click', async () => {
      try {
        const { project } = await api.createProject({
          name: `${tpl.name} — Cut`,
          templateId: tpl.id
        });
        await loadProject(project.id);
        toast(`Created "${project.name}" from template`);
      } catch (err) {
        toast(err.message);
      }
    });
    list.appendChild(card);
  });
}

function renderProductPhotoPicks() {
  const strip = $('productPhotoPicks');
  if (!strip) return;
  strip.innerHTML = '';

  const imageAssets = state.assets.filter((a) => a.type === 'image');
  imageAssets.forEach((asset) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `photo-pick-btn${state.selectedProductPhoto?.url === asset.url ? ' active' : ''}`;
    btn.title = asset.name;
    btn.innerHTML = `<img src="${asset.url}" alt="" loading="lazy" />`;
    btn.addEventListener('click', () => {
      selectProductPhoto(asset.url, asset.name);
    });
    strip.appendChild(btn);
  });

  if (state.selectedProductPhoto?.url) {
    $('selectedProductPreview').src = state.selectedProductPhoto.url;
    $('selectedProductLabel').textContent = state.selectedProductPhoto.name || 'Selected Product Photo';
  }
}

function selectProductPhoto(url, name) {
  state.selectedProductPhoto = { url, name };
  $('selectedProductPreview').src = url;
  $('selectedProductLabel').textContent = name || 'Product Photo';
  const nameInput = $('prodNameInput');
  if (nameInput && !nameInput.value.trim() && name) {
    nameInput.placeholder = name;
  }
  renderProductPhotoPicks();
}

function renderModelPicker() {
  const grid = $('modelPickerGrid');
  if (!grid) return;
  grid.innerHTML = '';

  const entries = [...state.models];
  if (state.customModel?.url) {
    entries.unshift({
      id: 'model-custom',
      name: state.customModel.name || 'Custom Model',
      role: 'Uploaded',
      url: state.customModel.url
    });
  }

  entries.forEach((model) => {
    const isSelected =
      (model.id === 'model-custom' && state.selectedModelId === 'model-custom') ||
      model.id === state.selectedModelId;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `model-card${isSelected ? ' active' : ''}`;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', String(isSelected));
    card.dataset.modelId = model.id;

    if (model.url) {
      const img = document.createElement('img');
      img.className = 'model-portrait';
      img.src = model.url;
      img.alt = model.name;
      img.loading = 'lazy';
      card.appendChild(img);
    } else {
      const noneBox = document.createElement('div');
      noneBox.className = 'model-none-visual';
      noneBox.textContent = 'No Model';
      card.appendChild(noneBox);
    }

    const check = document.createElement('span');
    check.className = 'model-check';
    check.textContent = '✓';
    card.appendChild(check);

    const meta = document.createElement('div');
    meta.className = 'model-card-meta';
    meta.innerHTML = `<span class="model-card-name"></span><span class="model-card-role"></span>`;
    meta.querySelector('.model-card-name').textContent = model.name;
    meta.querySelector('.model-card-role').textContent = model.role;
    card.appendChild(meta);

    card.addEventListener('click', () => {
      state.selectedModelId = model.id;
      renderModelPicker();
    });
    grid.appendChild(card);
  });
}

function renderProductTemplates() {
  const list = $('productTemplateGrid');
  if (!list) return;
  list.innerHTML = '';

  state.productTemplates.forEach((tpl) => {
    const isSelected = state.selectedProductTemplateId === tpl.id;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `prod-template-card${isSelected ? ' active' : ''}`;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', String(isSelected));
    card.dataset.productTemplateId = tpl.id;
    card.innerHTML = `
      <div class="prod-template-top">
        <span class="prod-template-name"></span>
        <span class="prod-template-meta"></span>
      </div>
      <span class="prod-template-desc"></span>
    `;
    card.querySelector('.prod-template-name').textContent = tpl.name;
    card.querySelector('.prod-template-meta').textContent = `${tpl.aspectRatio} · ${tpl.durationLabel}`;
    card.querySelector('.prod-template-desc').textContent = tpl.description;

    card.addEventListener('click', () => {
      state.selectedProductTemplateId = tpl.id;
      renderProductTemplates();
    });
    list.appendChild(card);
  });
}

function switchLeftTab(tab) {
  document.querySelectorAll('[data-left-tab]').forEach((b) => {
    const active = b.dataset.leftTab === tab;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  $('leftPaneGenerate').classList.toggle('hidden', tab !== 'generate');
  $('leftPaneMedia').classList.toggle('hidden', tab !== 'media');
  $('leftPaneScript').classList.toggle('hidden', tab !== 'script');
  $('leftPaneTemplates').classList.toggle('hidden', tab !== 'templates');
}

function switchGenMode(mode) {
  state.genMode = mode;
  document.querySelectorAll('[data-gen-mode]').forEach((b) => {
    const active = b.dataset.genMode === mode;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  $('productGenPanel').classList.toggle('hidden', mode !== 'product');
  $('promptGenPanel').classList.toggle('hidden', mode !== 'prompt');
}

function showGenerationSummary(summary) {
  const banner = $('genResultBanner');
  if (!banner || !summary) return;
  banner.classList.remove('hidden');

  if (summary.mode === 'product-video') {
    $('genResultTitle').textContent = `${summary.productName} · Ready`;
    $('genResultMeta').textContent = `${summary.aspectRatio} · ${summary.sceneCount} scenes · ${summary.totalDuration}s`;
    $('genResultDetail').textContent =
      `Model: ${summary.modelName} · Template: ${summary.templateName} · Look: ${summary.recommendedGrade} · Score: ${summary.recommendedAudio}`;
  } else {
    $('genResultTitle').textContent = `${summary.title || 'Generated Video'} · Ready`;
    $('genResultMeta').textContent = `${summary.aspectRatio} · ${summary.sceneCount} scenes · ${summary.totalDuration}s`;
    $('genResultDetail').textContent =
      `Direction: ${summary.moodLabel} · Look: ${summary.recommendedGrade} · Score: ${summary.recommendedAudio}`;
  }
}

function applyGeneratedProject(project, summary) {
  setPlaying(false);
  state.project = project;
  state.selectedSceneId = project.scenes[0]?.id || null;
  state.currentTime = 0;

  $('projectNameInput').value = project.name;
  renderer.preloadProjectMedia(project);
  applyAspectRatioUI();
  renderInspector();
  renderTimeline();
  renderExportHistory();
  drawCurrentFrame();
  showGenerationSummary(summary);
  setSaveStatus('Synced', 'saved');

  // Repaint crisp frames once freshly loaded images decode, then auto-preview
  setTimeout(() => drawCurrentFrame(), 180);
  setTimeout(() => {
    drawCurrentFrame();
    setPlaying(true);
  }, 420);
}

function renderInspector() {
  if (!state.project) return;
  const scene = getSceneById(state.selectedSceneId);
  if (scene) {
    const idx = state.project.scenes.findIndex((s) => s.id === scene.id);
    $('inspectorSceneTitle').textContent = `Scene ${idx + 1} of ${state.project.scenes.length}`;
    $('scTitle').value = scene.title || '';
    $('scHeadline').value = scene.headline || '';
    $('scSubtitle').value = scene.subtitle || '';
    $('scDuration').value = scene.duration || 3.5;
    $('scDurationVal').textContent = `${Number(scene.duration || 3.5).toFixed(1)}s`;
    $('scCamera').value = scene.camera || 'slow-push';
    $('scTransition').value = scene.transition || 'crossfade';
    $('scOverlayPos').value = scene.overlayPosition || 'bottom-left';
    if ($('scLayout')) $('scLayout').value = scene.layout || 'fullscreen';
    if ($('scBadgeText')) $('scBadgeText').value = scene.badgeText || '';

    document.querySelectorAll('#scAccentSwatches .color-dot').forEach((dot) => {
      dot.classList.toggle('active', dot.dataset.color?.toLowerCase() === (scene.accentColor || '#e85d3f').toLowerCase());
    });
  }

  // Color Grade
  const g = state.project.grade || {};
  document.querySelectorAll('#gradePresets .preset-chip').forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.grade === g.preset);
  });
  $('grExposure').value = g.exposure ?? 0;
  $('grExposureVal').textContent = Number(g.exposure ?? 0).toFixed(2);
  $('grContrast').value = g.contrast ?? 1.08;
  $('grContrastVal').textContent = Number(g.contrast ?? 1.08).toFixed(2);
  $('grSaturation').value = g.saturation ?? 1.06;
  $('grSaturationVal').textContent = Number(g.saturation ?? 1.06).toFixed(2);
  $('grWarmth').value = g.warmth ?? 0.14;
  $('grWarmthVal').textContent = `${Number(g.warmth ?? 0) >= 0 ? '+' : ''}${Number(g.warmth ?? 0).toFixed(2)}`;
  $('grVignette').value = g.vignette ?? 0.34;
  $('grVignetteVal').textContent = `${Math.round((g.vignette ?? 0) * 100)}%`;
  $('grGrain').value = g.grain ?? 0.16;
  $('grGrainVal').textContent = `${Math.round((g.grain ?? 0) * 100)}%`;
  $('grLetterbox').value = g.letterbox ?? 0;
  $('grLetterboxVal').textContent = (g.letterbox ?? 0) > 0 ? `${Math.round(g.letterbox * 100)}%` : 'Off';

  // Captions & Audio
  const c = state.project.captions || {};
  $('capEnabled').checked = c.enabled !== false;
  $('capStyle').value = c.style || 'editorial';
  $('capPosition').value = c.position || 'lower';
  $('capScale').value = c.scale ?? 1.0;
  $('capScaleVal').textContent = `${Math.round((c.scale ?? 1.0) * 100)}%`;

  const a = state.project.audio || {};
  $('audioTrack').value = a.track || 'ambient-pulse';
  $('audioVolume').value = a.volume ?? 0.72;
  $('audioVolumeVal').textContent = `${Math.round((a.volume ?? 0.72) * 100)}%`;
  $('audioFadeOut').value = a.fadeOut ?? 1.2;
  $('audioFadeOutVal').textContent = `${Number(a.fadeOut ?? 1.2).toFixed(1)}s`;
}

function renderTimeline() {
  if (!state.project) return;
  const total = getTotalDuration();
  const trackWidth = Math.max(760, Math.ceil((total + 2) * PX_PER_SEC));
  const tracks = $('timelineTracks');
  tracks.style.width = `${trackWidth}px`;

  // Ruler
  const ruler = $('timelineRuler');
  ruler.innerHTML = '';
  const maxSec = Math.ceil(total + 2);
  for (let s = 0; s <= maxSec; s += 1) {
    const tick = document.createElement('div');
    tick.className = 'ruler-tick';
    tick.style.left = `${s * PX_PER_SEC}px`;
    tick.textContent = `${s}s`;
    ruler.appendChild(tick);
  }

  // Video Scene Track
  const vTrack = $('videoTrack');
  const cTrack = $('captionTrack');
  vTrack.innerHTML = '';
  cTrack.innerHTML = '';

  state.project.scenes.forEach((scene, idx) => {
    const widthPx = Math.max(84, Math.round((Number(scene.duration) || 3) * PX_PER_SEC) - 3);

    const clip = document.createElement('div');
    clip.className = `scene-clip${scene.id === state.selectedSceneId ? ' selected' : ''}`;
    clip.dataset.sceneId = scene.id;
    clip.style.width = `${widthPx}px`;

    if (scene.mediaType === 'image' && scene.mediaUrl) {
      const thumb = document.createElement('img');
      thumb.className = 'clip-thumb';
      thumb.src = scene.mediaUrl;
      thumb.alt = scene.title;
      clip.appendChild(thumb);
    } else {
      const swatch = document.createElement('div');
      swatch.className = 'clip-thumb swatch-amber';
      clip.appendChild(swatch);
    }

    const info = document.createElement('div');
    info.className = 'clip-info';
    info.innerHTML = `<span class="clip-title"></span><span class="clip-meta"></span>`;
    info.querySelector('.clip-title').textContent = scene.title || `Scene ${idx + 1}`;
    info.querySelector('.clip-meta').textContent = `${Number(scene.duration).toFixed(1)}s · ${scene.transition}`;
    clip.appendChild(info);

    const orderBtns = document.createElement('div');
    orderBtns.className = 'clip-order-btns';

    const leftBtn = document.createElement('button');
    leftBtn.className = 'clip-move';
    leftBtn.type = 'button';
    leftBtn.textContent = '‹';
    leftBtn.title = 'Move scene earlier';
    leftBtn.disabled = idx === 0;
    leftBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      moveScene(idx, -1);
    });

    const rightBtn = document.createElement('button');
    rightBtn.className = 'clip-move';
    rightBtn.type = 'button';
    rightBtn.textContent = '›';
    rightBtn.title = 'Move scene later';
    rightBtn.disabled = idx === state.project.scenes.length - 1;
    rightBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      moveScene(idx, 1);
    });

    orderBtns.append(leftBtn, rightBtn);
    clip.appendChild(orderBtns);

    clip.addEventListener('click', () => selectScene(scene.id, true));
    vTrack.appendChild(clip);

    // Caption Clip
    const cap = document.createElement('div');
    cap.className = 'caption-clip';
    cap.style.width = `${widthPx}px`;
    cap.textContent = scene.subtitle || scene.headline || '(No caption)';
    cap.addEventListener('click', () => selectScene(scene.id, true));
    cTrack.appendChild(cap);
  });

  // Audio Score Bar
  const aRow = $('audioTrackRow');
  aRow.innerHTML = '';
  const trackName = state.project.audio?.track || 'none';
  if (trackName !== 'none') {
    const bar = document.createElement('div');
    bar.className = 'audio-bar';
    bar.style.width = `${Math.max(120, Math.round(total * PX_PER_SEC))}px`;

    const label = document.createElement('span');
    label.textContent = `SCORE · ${trackName.toUpperCase()} (${Math.round((state.project.audio?.volume ?? 0.72) * 100)}%)`;

    const bars = document.createElement('div');
    bars.className = 'waveform-bars';
    const barCount = Math.min(72, Math.max(14, Math.floor(total * 3.5)));
    for (let i = 0; i < barCount; i += 1) {
      const sp = document.createElement('span');
      const h = 4 + Math.round(Math.abs(Math.sin(i * 0.7 + 1.2) * Math.cos(i * 0.35)) * 10);
      sp.style.height = `${h}px`;
      bars.appendChild(sp);
    }

    bar.append(label, bars);
    aRow.appendChild(bar);
  }

  updatePlayheadPosition();
}

function moveScene(index, delta) {
  const scenes = state.project.scenes;
  const target = index + delta;
  if (target < 0 || target >= scenes.length) return;
  const [moved] = scenes.splice(index, 1);
  scenes.splice(target, 0, moved);
  renderTimeline();
  renderInspector();
  drawCurrentFrame();
  scheduleSave();
}

function addNewSceneFromAsset(asset) {
  const newScene = {
    id: `sc_${Math.random().toString(16).slice(2, 10)}`,
    title: asset ? asset.name : `Scene ${state.project.scenes.length + 1}`,
    mediaType: asset ? asset.type : 'motion',
    mediaUrl: asset ? asset.url : '',
    motionStyle: 'amber-ember',
    duration: 3.4,
    camera: 'slow-push',
    transition: 'crossfade',
    headline: asset ? asset.name.toUpperCase().slice(0, 22) : 'NEW SCENE',
    subtitle: 'Crafted in ReelCraft Cloud Studio.',
    overlayPosition: 'bottom-left',
    accentColor: '#e85d3f'
  };
  state.project.scenes.push(newScene);
  renderer.preloadProjectMedia(state.project);
  selectScene(newScene.id, true);
  scheduleSave();
  toast(`Added "${newScene.title}" to timeline`);
}

function splitCurrentScene() {
  const info = renderer.getTimelineState(state.project, state.currentTime);
  if (!info.scene) return;
  const dur = Number(info.scene.duration) || 3;
  if (dur < 2.2) {
    toast('Scene is too short to split (minimum 2.2s)');
    return;
  }
  const splitPoint = Math.max(1.0, Math.min(dur - 1.0, Number(info.localTime.toFixed(1)) || Number((dur / 2).toFixed(1))));
  const secondDur = Number((dur - splitPoint).toFixed(1));
  info.scene.duration = splitPoint;

  const clone = {
    ...structuredClone(info.scene),
    id: `sc_${Math.random().toString(16).slice(2, 10)}`,
    title: `${info.scene.title} (Part 2)`,
    duration: secondDur,
    transition: 'cut'
  };
  state.project.scenes.splice(info.index + 1, 0, clone);
  selectScene(clone.id, false);
  scheduleSave();
  toast('Scene split at playhead');
}

async function loadProject(projectId) {
  setPlaying(false);
  const { project } = await api.getProject(projectId);
  state.project = project;
  state.selectedSceneId = project.scenes[0]?.id || null;
  state.currentTime = 0;

  $('projectNameInput').value = project.name;
  renderer.preloadProjectMedia(project);
  applyAspectRatioUI();
  renderInspector();
  renderTimeline();
  renderExportHistory();
  drawCurrentFrame();
  setSaveStatus('Synced', 'saved');
}

async function refreshProjectsModal() {
  const { projects } = await api.listProjects();
  state.projects = projects;
  const list = $('projectsList');
  list.innerHTML = '';

  projects.forEach((p) => {
    const row = document.createElement('div');
    row.className = `project-row${p.id === state.project?.id ? ' active' : ''}`;
    row.innerHTML = `
      <div class="project-row-left">
        ${p.thumbnail ? `<img class="project-row-thumb" src="${p.thumbnail}" alt="" />` : '<div class="project-row-thumb swatch-amber"></div>'}
        <div>
          <div class="project-row-title"></div>
          <div class="project-row-meta"></div>
        </div>
      </div>
      <div class="project-row-actions">
        <button class="btn btn-secondary btn-sm" data-act="open" type="button">Open</button>
        <button class="btn btn-ghost btn-sm" data-act="dup" type="button">Copy</button>
        <button class="btn-mini danger" data-act="del" type="button">Delete</button>
      </div>
    `;
    row.querySelector('.project-row-title').textContent = p.name;
    row.querySelector('.project-row-meta').textContent = `${p.aspectRatio} · ${p.sceneCount} scenes · ${p.totalDuration}s`;

    row.querySelector('[data-act="open"]').addEventListener('click', async () => {
      await loadProject(p.id);
      $('projectsModal').classList.add('hidden');
    });

    row.querySelector('[data-act="dup"]').addEventListener('click', async () => {
      const { project } = await api.duplicateProject(p.id);
      await loadProject(project.id);
      await refreshProjectsModal();
      toast('Project duplicated');
    });

    row.querySelector('[data-act="del"]').addEventListener('click', async () => {
      if (state.projects.length <= 1) {
        toast('Keep at least one project in your studio.');
        return;
      }
      await api.deleteProject(p.id);
      if (state.project?.id === p.id) {
        const next = state.projects.find((item) => item.id !== p.id);
        if (next) await loadProject(next.id);
      }
      await refreshProjectsModal();
      toast('Project deleted');
    });

    list.appendChild(row);
  });
}

function renderExportHistory() {
  const list = $('renderHistoryList');
  const renders = state.project?.renders || [];
  if (!renders.length) {
    list.innerHTML = '<div class="render-item"><span>No exports recorded yet for this project.</span></div>';
    return;
  }
  list.innerHTML = '';
  renders.slice(0, 6).forEach((r) => {
    const item = document.createElement('div');
    item.className = 'render-item';
    const mb = r.sizeBytes ? `${(r.sizeBytes / (1024 * 1024)).toFixed(2)} MB` : 'JSON';
    item.innerHTML = `<span>${r.resolution} · ${r.fps}p · ${r.duration}s</span><span>${mb}</span>`;
    list.appendChild(item);
  });
}

function bindEvents() {
  // Left & Right Panel Tabs
  document.querySelectorAll('[data-left-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchLeftTab(btn.dataset.leftTab);
    });
  });

  document.querySelectorAll('[data-right-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.rightTab;
      document.querySelectorAll('[data-right-tab]').forEach((b) => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-selected', String(b === btn));
      });
      $('rightPaneScene').classList.toggle('hidden', tab !== 'scene');
      $('rightPaneColor').classList.toggle('hidden', tab !== 'color');
      $('rightPaneAudio').classList.toggle('hidden', tab !== 'audio');
    });
  });

  // Topbar AI Create quick jump
  $('btnQuickGenerate')?.addEventListener('click', () => {
    switchLeftTab('generate');
    if (state.genMode === 'prompt') {
      $('textVideoPrompt')?.focus();
    } else {
      $('prodNameInput')?.focus();
    }
  });

  // Generator Mode Switch (Product Video vs Text to Video)
  document.querySelectorAll('[data-gen-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchGenMode(btn.dataset.genMode);
    });
  });

  // Product Photo Upload & Drag-Drop inside AI Studio
  const prodPhotoInput = $('productPhotoInput');
  const prodDropzone = $('productPhotoDropzone');
  const uploadProductPhoto = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast('Please choose an image file (JPG, PNG, WebP) for your product photo.');
      return;
    }
    try {
      toast(`Uploading product photo ${file.name}...`);
      const { asset } = await api.uploadAsset(file);
      state.assets.unshift(asset);
      renderAssets();
      selectProductPhoto(asset.url, asset.name);
      if (!$('prodNameInput').value.trim()) {
        $('prodNameInput').value = asset.name;
      }
      toast(`Selected "${asset.name}" as product photo`);
    } catch (err) {
      toast(`Upload failed: ${err.message}`);
    }
  };

  $('btnUploadProductPhoto')?.addEventListener('click', () => prodPhotoInput?.click());
  prodDropzone?.addEventListener('click', () => prodPhotoInput?.click());
  prodPhotoInput?.addEventListener('change', (e) => {
    const [file] = e.target.files || [];
    uploadProductPhoto(file);
    prodPhotoInput.value = '';
  });
  prodDropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    prodDropzone.classList.add('dragover');
  });
  prodDropzone?.addEventListener('dragleave', () => prodDropzone.classList.remove('dragover'));
  prodDropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    prodDropzone.classList.remove('dragover');
    const [file] = e.dataTransfer?.files || [];
    uploadProductPhoto(file);
  });

  // Custom Model Upload
  const customModelInput = $('customModelInput');
  $('btnUploadCustomModel')?.addEventListener('click', () => customModelInput?.click());
  customModelInput?.addEventListener('change', async (e) => {
    const [file] = e.target.files || [];
    customModelInput.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast('Please upload an image file for your custom model.');
      return;
    }
    try {
      toast(`Uploading model portrait ${file.name}...`);
      const { asset } = await api.uploadAsset(file);
      state.assets.unshift(asset);
      state.customModel = { url: asset.url, name: asset.name };
      state.selectedModelId = 'model-custom';
      renderAssets();
      renderProductPhotoPicks();
      renderModelPicker();
      toast(`Selected custom model "${asset.name}"`);
    } catch (err) {
      toast(`Model upload failed: ${err.message}`);
    }
  });

  // Feature 1: Generate Product Video
  $('btnGenerateProductVideo')?.addEventListener('click', async () => {
    if (!state.project) return;
    const photoUrl = state.selectedProductPhoto?.url;
    if (!photoUrl) {
      toast('Please upload or choose a product photo first.');
      return;
    }
    const btn = $('btnGenerateProductVideo');
    const prevLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Generating Product Video...';

    try {
      const { project, summary } = await api.generateProductVideo(state.project.id, {
        productName: $('prodNameInput').value.trim() || state.selectedProductPhoto.name,
        productPhotoUrl: photoUrl,
        priceBadge: $('prodBadgeInput').value.trim(),
        modelId: state.selectedModelId === 'model-custom' ? 'model-none' : state.selectedModelId,
        customModelUrl: state.selectedModelId === 'model-custom' ? state.customModel?.url || '' : '',
        templateId: state.selectedProductTemplateId,
        prompt: $('prodPromptInput').value.trim()
      });
      applyGeneratedProject(project, summary);
      toast(`Generated ${summary.sceneCount}-scene product video (${summary.totalDuration}s)`);
    } catch (err) {
      toast(`Generation failed: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = prevLabel;
    }
  });

  // Prompt Idea Chips
  document.querySelectorAll('#promptIdeaChips .idea-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const box = $('textVideoPrompt');
      if (!box) return;
      box.value = chip.dataset.prompt || '';
      box.focus();
    });
  });

  // Feature 2: Generate Video from Text Description
  $('btnGenerateFromPrompt')?.addEventListener('click', async () => {
    if (!state.project) return;
    const prompt = $('textVideoPrompt').value.trim();
    if (!prompt) {
      toast('Describe the kind of video you want to make first.');
      $('textVideoPrompt')?.focus();
      return;
    }
    const btn = $('btnGenerateFromPrompt');
    const prevLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Directing Video...';

    try {
      const { project, summary } = await api.generateFromPrompt(state.project.id, {
        prompt,
        aspectRatio: $('promptAspectRatio').value,
        durationPreset: $('promptDuration').value,
        stylePreset: $('promptStyle').value,
        useMotionOnly: $('promptMotionOnly').checked
      });
      applyGeneratedProject(project, summary);
      toast(`Generated "${summary.title}" (${summary.sceneCount} scenes · ${summary.totalDuration}s)`);
    } catch (err) {
      toast(`Generation failed: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = prevLabel;
    }
  });

  // Generation Result Quick Actions
  $('btnReplayGenerated')?.addEventListener('click', () => {
    state.currentTime = 0;
    drawCurrentFrame();
    setPlaying(true);
  });
  $('btnExportGenerated')?.addEventListener('click', () => {
    setPlaying(false);
    renderExportHistory();
    $('exportModal').classList.remove('hidden');
  });

  // Topbar controls
  $('projectNameInput').addEventListener('input', (e) => {
    if (!state.project) return;
    state.project.name = e.target.value;
    scheduleSave();
  });

  document.querySelectorAll('[data-ratio]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.project) return;
      state.project.aspectRatio = btn.dataset.ratio;
      applyAspectRatioUI();
      drawCurrentFrame();
      scheduleSave();
    });
  });

  document.querySelectorAll('[data-fps]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.project) return;
      state.project.fps = Number(btn.dataset.fps);
      applyAspectRatioUI();
      scheduleSave();
    });
  });

  $('btnSafeGuides').addEventListener('click', (e) => {
    const active = e.currentTarget.getAttribute('aria-pressed') === 'true';
    e.currentTarget.setAttribute('aria-pressed', String(!active));
    $('safeOverlay').classList.toggle('hidden', active);
  });

  // Transport controls
  $('btnPlayPause').addEventListener('click', () => setPlaying(!state.isPlaying));
  $('btnToStart').addEventListener('click', () => {
    state.currentTime = 0;
    drawCurrentFrame();
  });
  $('btnStepBack').addEventListener('click', () => {
    setPlaying(false);
    state.currentTime = Math.max(0, state.currentTime - 1 / (state.project?.fps || 30));
    drawCurrentFrame();
  });
  $('btnStepForward').addEventListener('click', () => {
    setPlaying(false);
    state.currentTime = Math.min(getTotalDuration(), state.currentTime + 1 / (state.project?.fps || 30));
    drawCurrentFrame();
  });
  $('btnLoop').addEventListener('click', (e) => {
    state.loop = !state.loop;
    e.currentTarget.classList.toggle('active', state.loop);
  });
  $('btnMute').addEventListener('click', () => {
    audio.setMuted(!audio.muted);
    $('iconVolOn').classList.toggle('hidden', audio.muted);
    $('iconVolOff').classList.toggle('hidden', !audio.muted);
  });

  // Timeline ruler scrubbing
  const ruler = $('timelineRuler');
  let scrubbing = false;
  const scrubToEvent = (e) => {
    const rect = ruler.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left);
    state.currentTime = Math.min(getTotalDuration(), x / PX_PER_SEC);
    drawCurrentFrame();
  };
  ruler.addEventListener('pointerdown', (e) => {
    scrubbing = true;
    setPlaying(false);
    ruler.setPointerCapture(e.pointerId);
    scrubToEvent(e);
  });
  ruler.addEventListener('pointermove', (e) => {
    if (scrubbing) scrubToEvent(e);
  });
  ruler.addEventListener('pointerup', () => {
    scrubbing = false;
  });

  // Timeline actions
  $('btnAddScene').addEventListener('click', () => addNewSceneFromAsset(null));
  $('btnSplitScene').addEventListener('click', splitCurrentScene);

  // Motion backdrops
  document.querySelectorAll('.motion-card').forEach((card) => {
    card.addEventListener('click', () => {
      const scene = getSceneById(state.selectedSceneId);
      if (!scene) return;
      scene.mediaType = 'motion';
      scene.mediaUrl = '';
      scene.motionStyle = card.dataset.motion;
      renderTimeline();
      drawCurrentFrame();
      scheduleSave();
      toast(`Applied ${card.textContent.trim()} backdrop`);
    });
  });

  // Media Upload (Browse & Drag/Drop)
  const fileInput = $('mediaFileInput');
  const dropzone = $('uploadDropzone');
  $('btnBrowseMedia').addEventListener('click', () => fileInput.click());

  const handleFileUpload = async (file) => {
    if (!file) return;
    try {
      toast(`Uploading ${file.name}...`);
      const { asset } = await api.uploadAsset(file);
      state.assets.unshift(asset);
      renderAssets();
      renderProductPhotoPicks();
      toast(`Uploaded "${asset.name}" to studio library`);
    } catch (err) {
      toast(`Upload failed: ${err.message}`);
    }
  };

  fileInput.addEventListener('change', (e) => {
    const [file] = e.target.files || [];
    handleFileUpload(file);
    fileInput.value = '';
  });

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    const [file] = e.dataTransfer?.files || [];
    handleFileUpload(file);
  });

  // Script-to-Storyboard
  $('btnGenerateStoryboard').addEventListener('click', async () => {
    const script = $('scriptInput').value.trim();
    if (!script) {
      toast('Enter a script with one or more beats first.');
      return;
    }
    try {
      setPlaying(false);
      const { project, summary } = await api.generateStoryboard(state.project.id, {
        script,
        mood: $('scriptMood').value,
        useMotionOnly: $('scriptMotionOnly').checked
      });
      state.project = project;
      state.selectedSceneId = project.scenes[0]?.id || null;
      state.currentTime = 0;
      renderer.preloadProjectMedia(project);
      renderInspector();
      renderTimeline();
      drawCurrentFrame();
      toast(`Generated ${summary.sceneCount} scenes (${summary.totalDuration}s)`);
    } catch (err) {
      toast(err.message);
    }
  });

  // Scene Inspector Bindings
  const bindSceneField = (id, key, transform = (v) => v, onAfter = () => {}) => {
    $(id).addEventListener('input', (e) => {
      const scene = getSceneById(state.selectedSceneId);
      if (!scene) return;
      scene[key] = transform(e.target.value);
      onAfter(scene[key]);
      drawCurrentFrame();
      renderTimeline();
      scheduleSave();
    });
  };

  bindSceneField('scTitle', 'title');
  bindSceneField('scHeadline', 'headline');
  bindSceneField('scSubtitle', 'subtitle');
  bindSceneField('scDuration', 'duration', Number, (v) => {
    $('scDurationVal').textContent = `${v.toFixed(1)}s`;
  });
  bindSceneField('scCamera', 'camera');
  bindSceneField('scTransition', 'transition');
  bindSceneField('scOverlayPos', 'overlayPosition');
  if ($('scLayout')) bindSceneField('scLayout', 'layout');
  if ($('scBadgeText')) bindSceneField('scBadgeText', 'badgeText');

  document.querySelectorAll('#scAccentSwatches .color-dot').forEach((dot) => {
    dot.addEventListener('click', () => {
      const scene = getSceneById(state.selectedSceneId);
      if (!scene) return;
      scene.accentColor = dot.dataset.color;
      renderInspector();
      drawCurrentFrame();
      scheduleSave();
    });
  });

  $('btnDupScene').addEventListener('click', () => {
    const scene = getSceneById(state.selectedSceneId);
    if (!scene) return;
    const idx = state.project.scenes.findIndex((s) => s.id === scene.id);
    const copy = {
      ...structuredClone(scene),
      id: `sc_${Math.random().toString(16).slice(2, 10)}`,
      title: `${scene.title} (Copy)`
    };
    state.project.scenes.splice(idx + 1, 0, copy);
    selectScene(copy.id, true);
    scheduleSave();
  });

  $('btnDelScene').addEventListener('click', () => {
    if (state.project.scenes.length <= 1) {
      toast('A project needs at least one scene.');
      return;
    }
    state.project.scenes = state.project.scenes.filter((s) => s.id !== state.selectedSceneId);
    selectScene(state.project.scenes[0].id, true);
    scheduleSave();
  });

  // Grade Presets & Sliders
  document.querySelectorAll('#gradePresets .preset-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = state.gradePresets[btn.dataset.grade];
      if (!preset || !state.project) return;
      state.project.grade = { ...preset };
      renderInspector();
      drawCurrentFrame();
      scheduleSave();
    });
  });

  const bindGradeSlider = (id, key, fmt) => {
    $(id).addEventListener('input', (e) => {
      if (!state.project) return;
      const val = Number(e.target.value);
      state.project.grade[key] = val;
      $(`${id}Val`).textContent = fmt(val);
      drawCurrentFrame();
      scheduleSave();
    });
  };
  bindGradeSlider('grExposure', 'exposure', (v) => v.toFixed(2));
  bindGradeSlider('grContrast', 'contrast', (v) => v.toFixed(2));
  bindGradeSlider('grSaturation', 'saturation', (v) => v.toFixed(2));
  bindGradeSlider('grWarmth', 'warmth', (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`);
  bindGradeSlider('grVignette', 'vignette', (v) => `${Math.round(v * 100)}%`);
  bindGradeSlider('grGrain', 'grain', (v) => `${Math.round(v * 100)}%`);
  bindGradeSlider('grLetterbox', 'letterbox', (v) => (v > 0 ? `${Math.round(v * 100)}%` : 'Off'));

  // Captions & Audio Bindings
  $('capEnabled').addEventListener('change', (e) => {
    state.project.captions.enabled = e.target.checked;
    drawCurrentFrame();
    scheduleSave();
  });
  $('capStyle').addEventListener('change', (e) => {
    state.project.captions.style = e.target.value;
    drawCurrentFrame();
    scheduleSave();
  });
  $('capPosition').addEventListener('change', (e) => {
    state.project.captions.position = e.target.value;
    drawCurrentFrame();
    scheduleSave();
  });
  $('capScale').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    state.project.captions.scale = val;
    $('capScaleVal').textContent = `${Math.round(val * 100)}%`;
    drawCurrentFrame();
    scheduleSave();
  });

  $('audioTrack').addEventListener('change', (e) => {
    state.project.audio.track = e.target.value;
    if (state.isPlaying) {
      audio.start(state.project.audio.track, state.currentTime);
    }
    renderTimeline();
    scheduleSave();
  });
  $('audioVolume').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    state.project.audio.volume = val;
    $('audioVolumeVal').textContent = `${Math.round(val * 100)}%`;
    audio.setVolume(val);
    renderTimeline();
    scheduleSave();
  });
  $('audioFadeOut').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    state.project.audio.fadeOut = val;
    $('audioFadeOutVal').textContent = `${val.toFixed(1)}s`;
    scheduleSave();
  });

  // Modals
  $('btnProjects').addEventListener('click', async () => {
    await refreshProjectsModal();
    $('projectsModal').classList.remove('hidden');
  });

  $('btnCreateProject').addEventListener('click', async () => {
    const name = $('newProjectName').value.trim() || 'Untitled Reel';
    const templateId = $('newProjectTemplate').value;
    const { project } = await api.createProject({ name, templateId });
    $('newProjectName').value = '';
    await loadProject(project.id);
    $('projectsModal').classList.add('hidden');
    toast(`Created "${project.name}"`);
  });

  $('btnExportModal').addEventListener('click', () => {
    setPlaying(false);
    renderExportHistory();
    $('exportModal').classList.remove('hidden');
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $(btn.dataset.closeModal).classList.add('hidden');
    });
  });

  // Export Video (.webm)
  $('btnStartExport').addEventListener('click', async () => {
    if (state.isExporting || !state.project) return;
    state.isExporting = true;
    const btn = $('btnStartExport');
    btn.disabled = true;
    $('exportProgressWrap').classList.remove('hidden');
    $('exportStatusText').textContent = 'Rendering composite frames & score...';
    $('exportPercent').textContent = '0%';
    $('exportProgressBar').style.width = '0%';

    try {
      const result = await renderer.exportVideo(state.project, {
        quality: $('exportQuality').value,
        bitrate: Number($('exportBitrate').value),
        audioEngine: audio,
        onProgress: (p) => {
          const pct = Math.round(p * 100);
          $('exportPercent').textContent = `${pct}%`;
          $('exportProgressBar').style.width = `${pct}%`;
        }
      });

      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      const slug = state.project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'reelcraft-export';
      a.href = url;
      a.download = `${slug}-${result.resolution}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);

      const { render } = await api.logRender(state.project.id, {
        format: result.mimeType,
        resolution: result.resolution,
        fps: result.fps,
        duration: result.duration,
        sizeBytes: result.blob.size
      });
      state.project.renders = [render, ...(state.project.renders || [])];
      renderExportHistory();
      $('exportStatusText').textContent = 'Master render complete!';
      toast(`Exported ${a.download}`);
    } catch (err) {
      $('exportStatusText').textContent = `Export failed: ${err.message}`;
      toast(`Export error: ${err.message}`);
    } finally {
      state.isExporting = false;
      btn.disabled = false;
    }
  });

  $('btnExportJson').addEventListener('click', () => {
    if (!state.project) return;
    const blob = new Blob([JSON.stringify(state.project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.project.id}.reelcraft.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Downloaded project JSON');
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'Space') {
      e.preventDefault();
      setPlaying(!state.isPlaying);
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      setPlaying(false);
      state.currentTime = Math.max(0, state.currentTime - 0.1);
      drawCurrentFrame();
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      setPlaying(false);
      state.currentTime = Math.min(getTotalDuration(), state.currentTime + 0.1);
      drawCurrentFrame();
    } else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      splitCurrentScene();
    }
  });
}

async function boot() {
  bindEvents();
  try {
    const [health, tplRes, assetRes, projRes] = await Promise.all([
      api.health(),
      api.getTemplates(),
      api.listAssets(),
      api.listProjects()
    ]);

    $('regionChip').textContent = `fly · ${health.region || 'local'}`;
    state.templates = tplRes.templates || [];
    state.productTemplates = tplRes.productTemplates || [];
    state.models = tplRes.models || [];
    state.gradePresets = tplRes.gradePresets || {};
    state.assets = assetRes.assets || [];
    state.projects = projRes.projects || [];

    const firstProductAsset =
      state.assets.find((a) => a.type === 'image' && a.isProduct) ||
      state.assets.find((a) => a.type === 'image');
    if (firstProductAsset) {
      state.selectedProductPhoto = { url: firstProductAsset.url, name: firstProductAsset.name };
    }
    if (state.models.length > 0) {
      state.selectedModelId = state.models[0].id;
    }
    if (state.productTemplates.length > 0) {
      state.selectedProductTemplateId = state.productTemplates[0].id;
    }

    renderAssets();
    renderTemplates();
    renderProductPhotoPicks();
    renderModelPicker();
    renderProductTemplates();

    if (state.projects.length > 0) {
      await loadProject(state.projects[0].id);
    } else {
      const { project } = await api.createProject({ name: 'Untitled Reel' });
      await loadProject(project.id);
    }

    // Wait briefly for sample images to paint first crisp frame
    setTimeout(() => drawCurrentFrame(), 250);
    setTimeout(() => drawCurrentFrame(), 850);
  } catch (err) {
    toast(`Studio initialization error: ${err.message}`);
  }
}

boot();
