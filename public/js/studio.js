import { api } from './api.js';
import { StudioAudioEngine } from './audio.js';
import { ReelRenderer } from './renderer.js';

const PX_PER_SEC = 58;

const MOTION_SWATCH_CLASS = {
  'amber-ember': 'swatch-amber',
  'warm-studio': 'swatch-studio',
  'horizon-glow': 'swatch-horizon',
  'obsidian-beam': 'swatch-obsidian'
};

const $ = (id) => document.getElementById(id);

const state = {
  project: null,
  projects: [],
  assets: [],
  templates: [],
  gradePresets: {},
  selectedSceneId: null,
  currentTime: 0,
  isPlaying: false,
  loop: true,
  isExporting: false,
  saveTimer: null,
  saveInFlight: null,
  saveSeq: 0,
  rafId: null,
  lastTickWall: 0
};

const canvas = $('previewCanvas');
const renderer = new ReelRenderer(canvas, {
  onMediaLoaded: () => {
    if (!state.isPlaying && !state.isExporting) {
      drawCurrentFrame();
    }
  }
});
const audio = new StudioAudioEngine();

function makeClientSceneId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sc_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  }
  return `sc_${Math.random().toString(16).slice(2, 12)}`;
}

function isAnyModalOpen() {
  return !$('projectsModal').classList.contains('hidden') || !$('exportModal').classList.contains('hidden');
}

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

function cancelPendingSave() {
  if (state.saveTimer) {
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
  }
}

async function persistCurrentProjectNow() {
  if (!state.project) return;
  const projectId = state.project.id;
  const payload = structuredClone(state.project);
  const seq = ++state.saveSeq;

  const op = (async () => {
    try {
      const { project } = await api.saveProject(projectId, payload);
      if (state.project?.id === projectId && seq === state.saveSeq) {
        state.project.updatedAt = project.updatedAt;
        setSaveStatus('Synced', 'saved');
      }
    } catch (err) {
      if (state.project?.id === projectId && seq === state.saveSeq) {
        setSaveStatus('Sync Error', '');
      }
      toast(`Save failed: ${err.message}`);
    }
  })();

  state.saveInFlight = op;
  try {
    await op;
  } finally {
    if (state.saveInFlight === op) {
      state.saveInFlight = null;
    }
  }
}

async function flushPendingSave() {
  if (state.saveTimer) {
    cancelPendingSave();
    await persistCurrentProjectNow();
  } else if (state.saveInFlight) {
    await state.saveInFlight;
  }
}

function scheduleSave() {
  if (!state.project) return;
  setSaveStatus('Saving...', 'saving');
  cancelPendingSave();
  state.saveTimer = setTimeout(() => {
    state.saveTimer = null;
    persistCurrentProjectNow();
  }, 420);
}

function startProjectAudio(timeSec) {
  const a = state.project?.audio;
  audio.setVolume(a?.volume ?? 0.72);
  audio.start(a?.track || 'none', timeSec, {
    customUrl: a?.customUrl || null
  });
}

function syncSelectionToFrameInfo(info) {
  if (info?.scene && info.scene.id !== state.selectedSceneId) {
    state.selectedSceneId = info.scene.id;
    renderInspector();
    highlightSelectedTimelineClip();
  }
}

function selectScene(sceneId, seekToScene = false) {
  const scene = getSceneById(sceneId);
  if (!scene) return;
  state.selectedSceneId = scene.id;
  if (seekToScene) {
    state.currentTime = getSceneStartTime(scene.id) + 0.05;
    if (state.isPlaying) {
      startProjectAudio(state.currentTime);
    }
  }
  renderInspector();
  renderTimeline();
  drawCurrentFrame();
}

function drawCurrentFrame({ syncSelection = false } = {}) {
  if (!state.project) return;
  const info = renderer.renderFrame(state.project, state.currentTime, canvas, {
    isPlaying: state.isPlaying
  });
  const total = info.totalDuration || getTotalDuration();
  $('timecodeDisplay').textContent = formatTimecode(state.currentTime);
  $('durationDisplay').textContent = formatTimecode(total);
  $('sceneIndicator').textContent = `Scene ${info.index + 1} / ${state.project.scenes.length}`;
  updatePlayheadPosition();
  if (syncSelection) {
    syncSelectionToFrameInfo(info);
  }
}

function updatePlayheadPosition() {
  const ph = $('playhead');
  if (!ph) return;
  ph.style.transform = `translateX(${Math.round(state.currentTime * PX_PER_SEC)}px)`;
}

function setPlaying(playing) {
  if (state.isExporting) return;
  if (state.rafId !== null) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }

  const total = getTotalDuration();
  const shouldPlay = Boolean(playing && state.project && total > 0);
  state.isPlaying = shouldPlay;
  $('iconPlay').classList.toggle('hidden', shouldPlay);
  $('iconPause').classList.toggle('hidden', !shouldPlay);

  if (shouldPlay) {
    if (state.currentTime >= total - 0.05) {
      state.currentTime = 0;
    }
    state.lastTickWall = performance.now();
    startProjectAudio(state.currentTime);
    state.rafId = requestAnimationFrame(playbackLoop);
  } else {
    audio.stop();
    renderer.pauseAllVideos();
  }
}

function playbackLoop(now) {
  state.rafId = null;
  if (!state.isPlaying || !state.project) return;
  const total = getTotalDuration();
  if (total <= 0) {
    setPlaying(false);
    return;
  }

  const dt = Math.min(0.1, Math.max(0, (now - state.lastTickWall) / 1000));
  state.lastTickWall = now;
  state.currentTime += dt;

  if (state.currentTime >= total) {
    if (state.loop) {
      state.currentTime = 0;
      startProjectAudio(0);
    } else {
      state.currentTime = total;
      setPlaying(false);
      drawCurrentFrame({ syncSelection: true });
      return;
    }
  }

  audio.applyPlaybackEnvelope(state.currentTime, total, state.project.audio?.fadeOut ?? 1.2);
  const info = renderer.renderFrame(state.project, state.currentTime, canvas, { isPlaying: true });
  $('timecodeDisplay').textContent = formatTimecode(state.currentTime);
  $('sceneIndicator').textContent = `Scene ${info.index + 1} / ${state.project.scenes.length}`;
  updatePlayheadPosition();
  syncSelectionToFrameInfo(info);

  if (state.isPlaying) {
    state.rafId = requestAnimationFrame(playbackLoop);
  }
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

async function handleDeleteAsset(asset) {
  try {
    await api.deleteAsset(asset.filename);
    state.assets = state.assets.filter((a) => a.filename !== asset.filename);
    renderer.evictMediaUrl(asset.url);
    audio.evictCustomAudio(asset.url);

    // Reflect server-side cleanup in local project state immediately
    if (state.project) {
      let modified = false;
      for (const sc of state.project.scenes) {
        if (sc.mediaUrl === asset.url) {
          sc.mediaType = 'motion';
          sc.mediaUrl = '';
          modified = true;
        }
      }
      if (state.project.audio?.customUrl === asset.url) {
        state.project.audio.customUrl = null;
        state.project.audio.customName = null;
        if (state.project.audio.track === 'custom') {
          state.project.audio.track = 'ambient-pulse';
          if (state.isPlaying) {
            startProjectAudio(state.currentTime);
          }
        }
        modified = true;
      }
      if (modified) {
        renderInspector();
        renderTimeline();
        drawCurrentFrame();
      }
    }

    renderAssets();
    toast(`Deleted "${asset.name}"`);
  } catch (err) {
    toast(`Delete failed: ${err.message}`);
  }
}

function renderAssets() {
  const grid = $('assetGrid');
  $('assetCount').textContent = String(state.assets.length);
  grid.innerHTML = '';

  state.assets.forEach((asset) => {
    const card = document.createElement('div');
    card.className = 'asset-card';
    card.title =
      asset.type === 'audio'
        ? `Click to use "${asset.name}" as project soundtrack`
        : `Click to apply "${asset.name}" to selected scene`;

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
      vid.preload = 'metadata';
      card.appendChild(vid);
    } else {
      const badge = document.createElement('div');
      badge.className = 'asset-audio-thumb';
      badge.textContent = 'AUDIO TRACK';
      card.appendChild(badge);
    }

    const meta = document.createElement('div');
    meta.className = 'asset-meta';
    const nameEl = document.createElement('span');
    nameEl.className = 'asset-name';
    nameEl.textContent = asset.name;
    const subEl = document.createElement('span');
    subEl.className = 'asset-sub';
    subEl.textContent = asset.category || asset.type;
    meta.append(nameEl, subEl);
    card.appendChild(meta);

    if (!asset.builtin && asset.filename) {
      const delBtn = document.createElement('button');
      delBtn.className = 'asset-delete-btn';
      delBtn.type = 'button';
      delBtn.textContent = '×';
      delBtn.title = `Delete "${asset.name}"`;
      delBtn.setAttribute('aria-label', `Delete ${asset.name}`);
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        handleDeleteAsset(asset);
      });
      card.appendChild(delBtn);
    }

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
      if (!state.project || state.isExporting) return;
      if (asset.type === 'audio') {
        state.project.audio.track = 'custom';
        state.project.audio.customUrl = asset.url;
        state.project.audio.customName = asset.name;
        audio.preloadCustomAudio(asset.url).catch(() => {});
        if (state.isPlaying) {
          startProjectAudio(state.currentTime);
        }
        renderInspector();
        renderTimeline();
        scheduleSave();
        toast(`Set soundtrack to "${asset.name}"`);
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

    const top = document.createElement('div');
    top.className = 'template-top';
    const title = document.createElement('span');
    title.className = 'template-title';
    title.textContent = tpl.name;
    const badge = document.createElement('span');
    badge.className = 'template-badge';
    badge.textContent = `${tpl.aspectRatio} · ${tpl.durationLabel}`;
    top.append(title, badge);

    const desc = document.createElement('p');
    desc.className = 'template-desc';
    desc.textContent = tpl.description;

    const btn = document.createElement('button');
    btn.className = 'btn btn-secondary btn-sm';
    btn.type = 'button';
    btn.textContent = 'Use Template';
    btn.addEventListener('click', async () => {
      if (state.isExporting) return;
      try {
        await flushPendingSave();
        const { project } = await api.createProject({
          name: `${tpl.name} — Cut`,
          templateId: tpl.id
        });
        await loadProject(project.id, { flush: false });
        toast(`Created "${project.name}" from template`);
      } catch (err) {
        toast(err.message);
      }
    });

    card.append(top, desc, btn);
    list.appendChild(card);
  });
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
    const dur = Number(scene.duration || 3.5);
    $('scDuration').value = dur.toFixed(1);
    $('scDurationVal').textContent = `${dur.toFixed(1)}s`;
    $('scCamera').value = scene.camera || 'slow-push';
    $('scTransition').value = scene.transition || 'crossfade';
    $('scOverlayPos').value = scene.overlayPosition || 'auto';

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
  $('capUppercase').checked = Boolean(c.uppercase);
  $('capStyle').value = c.style || 'editorial';
  $('capPosition').value = c.position || 'lower';
  $('capScale').value = c.scale ?? 1.0;
  $('capScaleVal').textContent = `${Math.round((c.scale ?? 1.0) * 100)}%`;

  const a = state.project.audio || {};
  const customOpt = $('audioTrackCustomOption');
  const customNote = $('customAudioNote');
  if (a.customUrl) {
    customOpt.hidden = false;
    customOpt.textContent = `Custom · ${a.customName || 'Uploaded Audio'}`;
    if (a.track === 'custom') {
      customNote.textContent = `Active custom score: ${a.customName || 'Uploaded Audio'}`;
      customNote.classList.remove('hidden');
    } else {
      customNote.classList.add('hidden');
    }
  } else {
    customOpt.hidden = true;
    customNote.classList.add('hidden');
  }

  $('audioTrack').value = a.track === 'custom' && !a.customUrl ? 'ambient-pulse' : a.track || 'ambient-pulse';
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

  // Video Scene Track & Caption Track (exact pixel alignment with PX_PER_SEC)
  const vTrack = $('videoTrack');
  const cTrack = $('captionTrack');
  vTrack.innerHTML = '';
  cTrack.innerHTML = '';

  let cursorSec = 0;
  state.project.scenes.forEach((scene, idx) => {
    const dur = Number(scene.duration) || 3;
    const leftPx = Math.round(cursorSec * PX_PER_SEC);
    const nextLeftPx = Math.round((cursorSec + dur) * PX_PER_SEC);
    const widthPx = Math.max(4, nextLeftPx - leftPx - 2);
    cursorSec += dur;

    const clip = document.createElement('div');
    clip.className = `scene-clip${scene.id === state.selectedSceneId ? ' selected' : ''}`;
    clip.dataset.sceneId = scene.id;
    clip.style.left = `${leftPx}px`;
    clip.style.width = `${widthPx}px`;

    if (scene.mediaType === 'image' && scene.mediaUrl) {
      const thumb = document.createElement('img');
      thumb.className = 'clip-thumb';
      thumb.src = scene.mediaUrl;
      thumb.alt = scene.title;
      clip.appendChild(thumb);
    } else if (scene.mediaType === 'video' && scene.mediaUrl) {
      const thumb = document.createElement('video');
      thumb.className = 'clip-thumb';
      thumb.src = scene.mediaUrl;
      thumb.muted = true;
      thumb.preload = 'metadata';
      clip.appendChild(thumb);
    } else {
      const swatch = document.createElement('div');
      const swatchCls = MOTION_SWATCH_CLASS[scene.motionStyle] || 'swatch-amber';
      swatch.className = `clip-thumb ${swatchCls}`;
      clip.appendChild(swatch);
    }

    const info = document.createElement('div');
    info.className = 'clip-info';
    const titleSpan = document.createElement('span');
    titleSpan.className = 'clip-title';
    titleSpan.textContent = scene.title || `Scene ${idx + 1}`;
    const metaSpan = document.createElement('span');
    metaSpan.className = 'clip-meta';
    metaSpan.textContent = `${dur.toFixed(1)}s · ${scene.transition}`;
    info.append(titleSpan, metaSpan);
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
    cap.style.left = `${leftPx}px`;
    cap.style.width = `${widthPx}px`;
    cap.textContent = scene.subtitle || scene.headline || '(No caption)';
    cap.addEventListener('click', () => selectScene(scene.id, true));
    cTrack.appendChild(cap);
  });

  // Audio Score Bar (exact pixel width matching total duration)
  const aRow = $('audioTrackRow');
  aRow.innerHTML = '';
  const trackName = state.project.audio?.track || 'none';
  if (trackName !== 'none' && total > 0) {
    const bar = document.createElement('div');
    bar.className = 'audio-bar';
    bar.style.width = `${Math.max(4, Math.round(total * PX_PER_SEC))}px`;

    const displayTrack =
      trackName === 'custom'
        ? (state.project.audio?.customName || 'CUSTOM AUDIO').toUpperCase()
        : trackName.toUpperCase();
    const label = document.createElement('span');
    label.textContent = `SCORE · ${displayTrack} (${Math.round((state.project.audio?.volume ?? 0.72) * 100)}%)`;

    const bars = document.createElement('div');
    bars.className = 'waveform-bars';
    const barCount = Math.min(72, Math.max(8, Math.floor(total * 3.5)));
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
  if (!state.project || state.isExporting) return;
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
  if (!state.project || state.isExporting) return;
  const newScene = {
    id: makeClientSceneId(),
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
  if (!state.project || state.isExporting) return;
  const info = renderer.getTimelineState(state.project, state.currentTime);
  if (!info.scene) return;
  const dur = Number(info.scene.duration) || 3;
  if (dur < 2.2) {
    toast('Scene is too short to split (minimum 2.2s)');
    return;
  }
  const nearEdge = info.localTime < 0.25 || info.localTime > dur - 0.25;
  const rawSplit = nearEdge ? dur / 2 : info.localTime;
  const splitPoint = Math.max(1.0, Math.min(dur - 1.0, Number(rawSplit.toFixed(1))));
  const secondDur = Number((dur - splitPoint).toFixed(1));
  info.scene.duration = splitPoint;

  const clone = {
    ...structuredClone(info.scene),
    id: makeClientSceneId(),
    title: `${info.scene.title} (Part 2)`.slice(0, 80),
    duration: secondDur,
    transition: 'cut'
  };
  state.project.scenes.splice(info.index + 1, 0, clone);
  state.currentTime = info.sceneStart + splitPoint + 0.02;
  selectScene(clone.id, false);
  scheduleSave();
  toast('Scene split at playhead');
}

async function loadProject(projectId, { flush = true } = {}) {
  if (state.isExporting) return;
  setPlaying(false);
  if (flush) {
    await flushPendingSave();
  } else {
    cancelPendingSave();
  }
  const { project } = await api.getProject(projectId);
  state.project = project;
  state.selectedSceneId = project.scenes[0]?.id || null;
  state.currentTime = 0;

  $('projectNameInput').value = project.name;
  renderer.pauseAllVideos();
  renderer.preloadProjectMedia(project);
  if (project.audio?.customUrl) {
    audio.preloadCustomAudio(project.audio.customUrl).catch(() => {});
  }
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

    const left = document.createElement('div');
    left.className = 'project-row-left';

    if (p.thumbnail) {
      const thumbImg = document.createElement('img');
      thumbImg.className = 'project-row-thumb';
      thumbImg.src = p.thumbnail;
      thumbImg.alt = '';
      left.appendChild(thumbImg);
    } else {
      const thumbDiv = document.createElement('div');
      thumbDiv.className = 'project-row-thumb swatch-amber';
      left.appendChild(thumbDiv);
    }

    const textWrap = document.createElement('div');
    const titleEl = document.createElement('div');
    titleEl.className = 'project-row-title';
    titleEl.textContent = p.name;
    const metaEl = document.createElement('div');
    metaEl.className = 'project-row-meta';
    metaEl.textContent = `${p.aspectRatio} · ${p.sceneCount} scenes · ${p.totalDuration}s`;
    textWrap.append(titleEl, metaEl);
    left.appendChild(textWrap);

    const actions = document.createElement('div');
    actions.className = 'project-row-actions';

    const openBtn = document.createElement('button');
    openBtn.className = 'btn btn-secondary btn-sm';
    openBtn.type = 'button';
    openBtn.textContent = 'Open';
    openBtn.addEventListener('click', async () => {
      try {
        await loadProject(p.id);
        $('projectsModal').classList.add('hidden');
      } catch (err) {
        toast(`Failed to open project: ${err.message}`);
      }
    });

    const dupBtn = document.createElement('button');
    dupBtn.className = 'btn btn-ghost btn-sm';
    dupBtn.type = 'button';
    dupBtn.textContent = 'Copy';
    dupBtn.addEventListener('click', async () => {
      try {
        const { project } = await api.duplicateProject(p.id);
        await loadProject(project.id);
        await refreshProjectsModal();
        toast('Project duplicated');
      } catch (err) {
        toast(`Failed to duplicate project: ${err.message}`);
      }
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-mini danger';
    delBtn.type = 'button';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', async () => {
      if (state.projects.length <= 1) {
        toast('Keep at least one project in your studio.');
        return;
      }
      try {
        const deletingCurrent = state.project?.id === p.id;
        if (deletingCurrent) {
          cancelPendingSave();
        }
        await api.deleteProject(p.id);
        if (deletingCurrent) {
          const next = state.projects.find((item) => item.id !== p.id);
          if (next) await loadProject(next.id, { flush: false });
        }
        await refreshProjectsModal();
        toast('Project deleted');
      } catch (err) {
        toast(`Failed to delete project: ${err.message}`);
      }
    });

    actions.append(openBtn, dupBtn, delBtn);
    row.append(left, actions);
    list.appendChild(row);
  });
}

function renderExportHistory() {
  const list = $('renderHistoryList');
  const renders = state.project?.renders || [];
  list.innerHTML = '';
  if (!renders.length) {
    const empty = document.createElement('div');
    empty.className = 'render-item';
    const span = document.createElement('span');
    span.textContent = 'No exports recorded yet for this project.';
    empty.appendChild(span);
    list.appendChild(empty);
    return;
  }
  renders.slice(0, 6).forEach((r) => {
    const item = document.createElement('div');
    item.className = 'render-item';
    const mb = r.sizeBytes ? `${(r.sizeBytes / (1024 * 1024)).toFixed(2)} MB` : 'JSON';
    const left = document.createElement('span');
    left.textContent = `${r.resolution} · ${r.fps}p · ${r.duration}s`;
    const right = document.createElement('span');
    right.textContent = mb;
    item.append(left, right);
    list.appendChild(item);
  });
}

function jumpToStart() {
  if (!state.project) return;
  state.currentTime = 0;
  if (state.isPlaying) {
    startProjectAudio(0);
  }
  drawCurrentFrame({ syncSelection: true });
}

function stepBySeconds(deltaSec) {
  if (!state.project) return;
  setPlaying(false);
  state.currentTime = Math.max(0, Math.min(getTotalDuration(), state.currentTime + deltaSec));
  drawCurrentFrame({ syncSelection: true });
}

function bindEvents() {
  // Left & Right Panel Tabs
  document.querySelectorAll('[data-left-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.leftTab;
      document.querySelectorAll('[data-left-tab]').forEach((b) => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-selected', String(b === btn));
      });
      $('leftPaneMedia').classList.toggle('hidden', tab !== 'media');
      $('leftPaneScript').classList.toggle('hidden', tab !== 'script');
      $('leftPaneTemplates').classList.toggle('hidden', tab !== 'templates');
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

  // Topbar controls
  $('projectNameInput').addEventListener('input', (e) => {
    if (!state.project) return;
    const trimmed = e.target.value.trim();
    if (trimmed) {
      state.project.name = trimmed;
      scheduleSave();
    }
  });
  $('projectNameInput').addEventListener('blur', (e) => {
    if (!state.project) return;
    if (!e.target.value.trim()) {
      e.target.value = state.project.name;
    }
  });

  document.querySelectorAll('[data-ratio]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.project || state.isExporting) return;
      state.project.aspectRatio = btn.dataset.ratio;
      applyAspectRatioUI();
      drawCurrentFrame();
      scheduleSave();
    });
  });

  document.querySelectorAll('[data-fps]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.project || state.isExporting) return;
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
  $('btnToStart').addEventListener('click', jumpToStart);
  $('btnStepBack').addEventListener('click', () => stepBySeconds(-1 / (state.project?.fps || 30)));
  $('btnStepForward').addEventListener('click', () => stepBySeconds(1 / (state.project?.fps || 30)));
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
    if (!state.project) return;
    const rect = ruler.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left);
    state.currentTime = Math.min(getTotalDuration(), x / PX_PER_SEC);
    drawCurrentFrame({ syncSelection: true });
  };
  ruler.addEventListener('pointerdown', (e) => {
    if (!state.project || state.isExporting) return;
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
  ruler.addEventListener('pointercancel', () => {
    scrubbing = false;
  });

  // Timeline actions
  $('btnAddScene').addEventListener('click', () => addNewSceneFromAsset(null));
  $('btnSplitScene').addEventListener('click', splitCurrentScene);

  // Motion backdrops
  document.querySelectorAll('.motion-card').forEach((card) => {
    card.addEventListener('click', () => {
      if (!state.project || state.isExporting) return;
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
    if (!state.project || state.isExporting) return;
    const script = $('scriptInput').value.trim();
    if (!script) {
      toast('Enter a script with one or more beats first.');
      return;
    }
    try {
      setPlaying(false);
      cancelPendingSave();
      if (state.saveInFlight) {
        await state.saveInFlight;
      }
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
      setSaveStatus('Synced', 'saved');
      toast(`Generated ${summary.sceneCount} scenes (${summary.totalDuration}s)`);
    } catch (err) {
      toast(err.message);
    }
  });

  // Scene Inspector Bindings
  const bindSceneField = (id, key, transform = (v) => v, onAfter = () => {}) => {
    $(id).addEventListener('input', (e) => {
      if (!state.project || state.isExporting) return;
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

  document.querySelectorAll('#scAccentSwatches .color-dot').forEach((dot) => {
    dot.addEventListener('click', () => {
      if (!state.project || state.isExporting) return;
      const scene = getSceneById(state.selectedSceneId);
      if (!scene) return;
      scene.accentColor = dot.dataset.color;
      renderInspector();
      drawCurrentFrame();
      scheduleSave();
    });
  });

  $('btnDupScene').addEventListener('click', () => {
    if (!state.project || state.isExporting) return;
    const scene = getSceneById(state.selectedSceneId);
    if (!scene) return;
    const idx = state.project.scenes.findIndex((s) => s.id === scene.id);
    const copy = {
      ...structuredClone(scene),
      id: makeClientSceneId(),
      title: `${scene.title} (Copy)`.slice(0, 80)
    };
    state.project.scenes.splice(idx + 1, 0, copy);
    selectScene(copy.id, true);
    scheduleSave();
  });

  $('btnDelScene').addEventListener('click', () => {
    if (!state.project || state.isExporting) return;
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
      if (!preset || !state.project || state.isExporting) return;
      state.project.grade = { ...preset };
      renderInspector();
      drawCurrentFrame();
      scheduleSave();
    });
  });

  const bindGradeSlider = (id, key, fmt) => {
    $(id).addEventListener('input', (e) => {
      if (!state.project || state.isExporting) return;
      const val = Number(e.target.value);
      state.project.grade[key] = val;
      state.project.grade.preset = 'custom';
      document.querySelectorAll('#gradePresets .preset-chip').forEach((chip) => {
        chip.classList.remove('active');
      });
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
    if (!state.project || state.isExporting) return;
    state.project.captions.enabled = e.target.checked;
    drawCurrentFrame();
    scheduleSave();
  });
  $('capUppercase').addEventListener('change', (e) => {
    if (!state.project || state.isExporting) return;
    state.project.captions.uppercase = e.target.checked;
    drawCurrentFrame();
    scheduleSave();
  });
  $('capStyle').addEventListener('change', (e) => {
    if (!state.project || state.isExporting) return;
    state.project.captions.style = e.target.value;
    drawCurrentFrame();
    scheduleSave();
  });
  $('capPosition').addEventListener('change', (e) => {
    if (!state.project || state.isExporting) return;
    state.project.captions.position = e.target.value;
    // Apply project vertical zone across scenes so the change is immediately visible
    for (const sc of state.project.scenes) {
      sc.overlayPosition = 'auto';
    }
    renderInspector();
    drawCurrentFrame();
    scheduleSave();
  });
  $('capScale').addEventListener('input', (e) => {
    if (!state.project || state.isExporting) return;
    const val = Number(e.target.value);
    state.project.captions.scale = val;
    $('capScaleVal').textContent = `${Math.round(val * 100)}%`;
    drawCurrentFrame();
    scheduleSave();
  });

  $('audioTrack').addEventListener('change', (e) => {
    if (!state.project || state.isExporting) return;
    state.project.audio.track = e.target.value;
    if (state.isPlaying) {
      startProjectAudio(state.currentTime);
    }
    renderInspector();
    renderTimeline();
    scheduleSave();
  });
  $('audioVolume').addEventListener('input', (e) => {
    if (!state.project || state.isExporting) return;
    const val = Number(e.target.value);
    state.project.audio.volume = val;
    $('audioVolumeVal').textContent = `${Math.round(val * 100)}%`;
    audio.setVolume(val);
    renderTimeline();
    scheduleSave();
  });
  $('audioFadeOut').addEventListener('input', (e) => {
    if (!state.project || state.isExporting) return;
    const val = Number(e.target.value);
    state.project.audio.fadeOut = val;
    $('audioFadeOutVal').textContent = `${val.toFixed(1)}s`;
    scheduleSave();
  });

  // Modals
  $('btnProjects').addEventListener('click', async () => {
    if (state.isExporting) return;
    try {
      await refreshProjectsModal();
      $('projectsModal').classList.remove('hidden');
    } catch (err) {
      toast(`Failed to load projects: ${err.message}`);
    }
  });

  $('btnCreateProject').addEventListener('click', async () => {
    if (state.isExporting) return;
    try {
      const name = $('newProjectName').value.trim() || 'Untitled Reel';
      const templateId = $('newProjectTemplate').value;
      await flushPendingSave();
      const { project } = await api.createProject({ name, templateId });
      $('newProjectName').value = '';
      await loadProject(project.id, { flush: false });
      $('projectsModal').classList.add('hidden');
      toast(`Created "${project.name}"`);
    } catch (err) {
      toast(`Failed to create project: ${err.message}`);
    }
  });

  $('btnExportModal').addEventListener('click', () => {
    if (!state.project) return;
    setPlaying(false);
    renderExportHistory();
    $('exportModal').classList.remove('hidden');
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.isExporting && btn.dataset.closeModal === 'exportModal') return;
      $(btn.dataset.closeModal).classList.add('hidden');
    });
  });

  // Backdrop click closes modals (unless currently exporting)
  ['projectsModal', 'exportModal'].forEach((modalId) => {
    const backdrop = $(modalId);
    backdrop.addEventListener('click', (e) => {
      if (e.target !== backdrop) return;
      if (state.isExporting && modalId === 'exportModal') return;
      backdrop.classList.add('hidden');
    });
  });

  // Export Video (.webm)
  $('btnStartExport').addEventListener('click', async () => {
    if (state.isExporting || !state.project) return;
    state.isExporting = true;
    const exportProjectId = state.project.id;
    const exportProjectName = state.project.name;
    const btn = $('btnStartExport');
    const closeBtn = $('exportModal').querySelector('[data-close-modal="exportModal"]');
    btn.disabled = true;
    if (closeBtn) closeBtn.disabled = true;
    $('exportProgressWrap').classList.remove('hidden');
    $('exportStatusText').textContent = 'Preparing media & rendering composite frames...';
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
      const slug = exportProjectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'reelcraft-export';
      a.href = url;
      a.download = `${slug}-${result.resolution}.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);

      const { render } = await api.logRender(exportProjectId, {
        format: result.mimeType,
        resolution: result.resolution,
        fps: result.fps,
        duration: result.duration,
        sizeBytes: result.blob.size
      });
      if (state.project?.id === exportProjectId) {
        state.project.renders = [render, ...(state.project.renders || [])];
        renderExportHistory();
      }
      $('exportStatusText').textContent = 'Master render complete!';
      toast(`Exported ${a.download}`);
    } catch (err) {
      $('exportStatusText').textContent = `Export failed: ${err.message}`;
      toast(`Export error: ${err.message}`);
    } finally {
      state.isExporting = false;
      btn.disabled = false;
      if (closeBtn) closeBtn.disabled = false;
    }
  });

  $('btnExportJson').addEventListener('click', () => {
    if (!state.project) return;
    const blob = new Blob([JSON.stringify(state.project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.project.id}.reelcraft.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Downloaded project JSON');
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('projectsModal').classList.contains('hidden')) {
        $('projectsModal').classList.add('hidden');
      } else if (!$('exportModal').classList.contains('hidden') && !state.isExporting) {
        $('exportModal').classList.add('hidden');
      }
      return;
    }

    if (isAnyModalOpen() || state.isExporting) return;

    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.code === 'Space') {
      e.preventDefault();
      setPlaying(!state.isPlaying);
    } else if (e.code === 'Home') {
      e.preventDefault();
      jumpToStart();
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      const step = e.shiftKey ? 0.5 : 1 / (state.project?.fps || 30);
      stepBySeconds(-step);
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      const step = e.shiftKey ? 0.5 : 1 / (state.project?.fps || 30);
      stepBySeconds(step);
    } else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey && !e.altKey) {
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
    state.gradePresets = tplRes.gradePresets || {};
    state.assets = assetRes.assets || [];
    state.projects = projRes.projects || [];

    renderAssets();
    renderTemplates();

    if (state.projects.length > 0) {
      await loadProject(state.projects[0].id, { flush: false });
    } else {
      const { project } = await api.createProject({ name: 'Untitled Reel' });
      await loadProject(project.id, { flush: false });
    }
  } catch (err) {
    toast(`Studio initialization error: ${err.message}`);
  }
}

boot();
