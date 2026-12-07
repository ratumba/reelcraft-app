import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const BUILTIN_ASSETS = [
  {
    id: 'sample-tokyo-rain',
    name: 'Shibuya Lantern Alley',
    category: 'Cinema 35mm',
    type: 'image',
    url: '/assets/samples/tokyo-rain.jpg',
    builtin: true
  },
  {
    id: 'sample-coffee-pour',
    name: 'Morning Ceramic Pour-Over',
    category: 'Studio Craft',
    type: 'image',
    url: '/assets/samples/coffee-pour.jpg',
    builtin: true
  },
  {
    id: 'sample-coastal-drive',
    name: 'Pacific Coast Golden Hour',
    category: 'Travel Cinema',
    type: 'image',
    url: '/assets/samples/coastal-drive.jpg',
    builtin: true
  },
  {
    id: 'sample-studio-lens',
    name: 'Brass Cinema Prime Lens',
    category: 'Filmmaking',
    type: 'image',
    url: '/assets/samples/studio-lens.jpg',
    builtin: true
  }
];

export const REEL_TEMPLATES = [
  {
    id: 'tpl-editorial-film',
    name: 'Editorial Mini-Film',
    category: 'Cinema',
    aspectRatio: '9:16',
    durationLabel: '14s · 4 scenes',
    description: 'Slow-burn 35mm visual diary with Kodak Warm grading and editorial typography.',
    gradePreset: 'kodak-warm',
    audioTrack: 'ambient-pulse',
    captionStyle: 'editorial',
    scenes: [
      {
        title: 'Opening — Wet Lanterns',
        mediaType: 'image',
        mediaUrl: '/assets/samples/tokyo-rain.jpg',
        motionStyle: 'amber-ember',
        duration: 3.6,
        camera: 'slow-push',
        transition: 'crossfade',
        headline: 'SHIBUYA, 19:42',
        subtitle: 'When the rain turns every alley into liquid gold.',
        overlayPosition: 'bottom-left',
        accentColor: '#e85d3f'
      },
      {
        title: 'Ritual — First Pour',
        mediaType: 'image',
        mediaUrl: '/assets/samples/coffee-pour.jpg',
        motionStyle: 'warm-studio',
        duration: 3.4,
        camera: 'pan-right',
        transition: 'crossfade',
        headline: 'SLOW MORNINGS',
        subtitle: 'Steam rises before the city even wakes.',
        overlayPosition: 'bottom-left',
        accentColor: '#f59e0b'
      },
      {
        title: 'Horizon — Coastline',
        mediaType: 'image',
        mediaUrl: '/assets/samples/coastal-drive.jpg',
        motionStyle: 'horizon-glow',
        duration: 3.6,
        camera: 'pull-out',
        transition: 'slide-up',
        headline: 'HIGHWAY ONE',
        subtitle: 'Chasing the last ten minutes of golden light.',
        overlayPosition: 'bottom-left',
        accentColor: '#e85d3f'
      },
      {
        title: 'End Slate — Craft',
        mediaType: 'image',
        mediaUrl: '/assets/samples/studio-lens.jpg',
        motionStyle: 'obsidian-beam',
        duration: 3.4,
        camera: 'slow-push',
        transition: 'crossfade',
        headline: 'SHOT ON REELCRAFT',
        subtitle: 'Cut, graded, and mastered in the cloud.',
        overlayPosition: 'center',
        accentColor: '#f59e0b'
      }
    ]
  },
  {
    id: 'tpl-product-launch',
    name: 'Product Launch Teaser',
    category: 'Commercial',
    aspectRatio: '9:16',
    durationLabel: '10s · 3 scenes',
    description: 'High-impact kinetic teaser with crisp cuts, bold captions, and upbeat pulse.',
    gradePreset: 'editorial',
    audioTrack: 'upbeat-cut',
    captionStyle: 'kinetic',
    scenes: [
      {
        title: 'Hook — Precision Optics',
        mediaType: 'image',
        mediaUrl: '/assets/samples/studio-lens.jpg',
        motionStyle: 'obsidian-beam',
        duration: 3.0,
        camera: 'slow-push',
        transition: 'zoom-in',
        headline: 'BUILT FOR MAKERS',
        subtitle: 'Every frame deserves cinema-grade craft.',
        overlayPosition: 'center',
        accentColor: '#e85d3f'
      },
      {
        title: 'Feature — Motion Engine',
        mediaType: 'motion',
        mediaUrl: '',
        motionStyle: 'amber-ember',
        duration: 3.2,
        camera: 'static',
        transition: 'whip-left',
        headline: 'ZERO RENDER WAIT',
        subtitle: 'Live 60fps canvas timeline right in your browser.',
        overlayPosition: 'center',
        accentColor: '#f59e0b'
      },
      {
        title: 'CTA — Ship Faster',
        mediaType: 'image',
        mediaUrl: '/assets/samples/coastal-drive.jpg',
        motionStyle: 'horizon-glow',
        duration: 3.8,
        camera: 'pull-out',
        transition: 'crossfade',
        headline: 'LAUNCH TODAY',
        subtitle: 'Export crisp vertical reels in one click.',
        overlayPosition: 'center',
        accentColor: '#e85d3f'
      }
    ]
  },
  {
    id: 'tpl-cinema-widescreen',
    name: '16:9 Cinema Essay',
    category: 'Widescreen',
    aspectRatio: '16:9',
    durationLabel: '12s · 3 scenes',
    description: 'Anamorphic widescreen look with subtle film letterbox and cinema subtitles.',
    gradePreset: 'golden-hour',
    audioTrack: 'cinema-drone',
    captionStyle: 'cinema',
    scenes: [
      {
        title: 'Act I — Coastline',
        mediaType: 'image',
        mediaUrl: '/assets/samples/coastal-drive.jpg',
        motionStyle: 'horizon-glow',
        duration: 4.0,
        camera: 'pan-left',
        transition: 'crossfade',
        headline: 'CHAPTER I',
        subtitle: 'Light bends differently along the edge of the Pacific.',
        overlayPosition: 'bottom-left',
        accentColor: '#f59e0b'
      },
      {
        title: 'Act II — Quiet Craft',
        mediaType: 'image',
        mediaUrl: '/assets/samples/coffee-pour.jpg',
        motionStyle: 'warm-studio',
        duration: 4.0,
        camera: 'slow-push',
        transition: 'crossfade',
        headline: 'CHAPTER II',
        subtitle: 'Details take patience; rushing steals the texture.',
        overlayPosition: 'bottom-left',
        accentColor: '#e85d3f'
      },
      {
        title: 'Act III — Nightfall',
        mediaType: 'image',
        mediaUrl: '/assets/samples/tokyo-rain.jpg',
        motionStyle: 'amber-ember',
        duration: 4.0,
        camera: 'pull-out',
        transition: 'crossfade',
        headline: 'FIN.',
        subtitle: 'A ReelCraft Cloud Studio original study.',
        overlayPosition: 'center',
        accentColor: '#f59e0b'
      }
    ]
  }
];

export const GRADE_PRESETS = {
  'kodak-warm': {
    preset: 'kodak-warm',
    exposure: 0.02,
    contrast: 1.09,
    saturation: 1.08,
    warmth: 0.14,
    vignette: 0.34,
    grain: 0.16,
    letterbox: 0
  },
  'fuji-cool': {
    preset: 'fuji-cool',
    exposure: 0.0,
    contrast: 1.06,
    saturation: 0.96,
    warmth: -0.14,
    vignette: 0.28,
    grain: 0.14,
    letterbox: 0
  },
  'golden-hour': {
    preset: 'golden-hour',
    exposure: 0.04,
    contrast: 1.12,
    saturation: 1.18,
    warmth: 0.22,
    vignette: 0.38,
    grain: 0.12,
    letterbox: 0.08
  },
  noir: {
    preset: 'noir',
    exposure: -0.02,
    contrast: 1.28,
    saturation: 0.0,
    warmth: 0.0,
    vignette: 0.48,
    grain: 0.24,
    letterbox: 0.08
  },
  editorial: {
    preset: 'editorial',
    exposure: 0.03,
    contrast: 1.14,
    saturation: 1.04,
    warmth: 0.04,
    vignette: 0.22,
    grain: 0.08,
    letterbox: 0
  },
  clean: {
    preset: 'clean',
    exposure: 0,
    contrast: 1.0,
    saturation: 1.0,
    warmth: 0,
    vignette: 0.1,
    grain: 0,
    letterbox: 0
  }
};

function makeId(prefix) {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function sanitizeMediaUrl(url) {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.includes('..') || trimmed.includes('\\')) return '';
  if (/^\/(?:assets|uploads)\/[a-zA-Z0-9._/-]+$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function sanitizeColor(color, fallback = '#e85d3f') {
  if (typeof color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(color.trim())) {
    return color.trim();
  }
  return fallback;
}

const VALID_ASPECT_RATIOS = ['9:16', '1:1', '16:9'];
const VALID_FPS = [24, 30, 60];
const VALID_CAMERAS = ['slow-push', 'pull-out', 'pan-left', 'pan-right', 'static'];
const VALID_TRANSITIONS = ['cut', 'crossfade', 'slide-up', 'whip-left', 'zoom-in'];
const VALID_OVERLAY_POSITIONS = ['auto', 'center', 'bottom-left', 'top-left'];
const VALID_MOTION_STYLES = ['amber-ember', 'warm-studio', 'horizon-glow', 'obsidian-beam'];
const VALID_CAPTION_STYLES = ['editorial', 'kinetic', 'cinema', 'minimal'];
const VALID_CAPTION_POSITIONS = ['lower', 'center', 'top'];
const VALID_AUDIO_TRACKS = ['ambient-pulse', 'lofi-vinyl', 'cinema-drone', 'upbeat-cut', 'custom', 'none'];
const VALID_GRADE_PRESETS = new Set([...Object.keys(GRADE_PRESETS), 'custom']);

const MAX_SCENES_PER_PROJECT = 50;
const DEFAULT_MAX_UPLOAD_STORAGE_BYTES = 200 * 1024 * 1024; // 200 MB total upload quota

function sanitizeGrade(existing, updates) {
  const base = isPlainObject(existing) ? existing : GRADE_PRESETS['kodak-warm'];
  if (!isPlainObject(updates)) return base;
  const preset =
    typeof updates.preset === 'string' && VALID_GRADE_PRESETS.has(updates.preset)
      ? updates.preset
      : base.preset || 'kodak-warm';
  return {
    preset,
    exposure: clampNumber(updates.exposure, -0.5, 0.5, base.exposure ?? 0),
    contrast: clampNumber(updates.contrast, 0.5, 2.0, base.contrast ?? 1),
    saturation: clampNumber(updates.saturation, 0, 2.5, base.saturation ?? 1),
    warmth: clampNumber(updates.warmth, -0.5, 0.5, base.warmth ?? 0),
    vignette: clampNumber(updates.vignette, 0, 1, base.vignette ?? 0.3),
    grain: clampNumber(updates.grain, 0, 1, base.grain ?? 0.14),
    letterbox: clampNumber(updates.letterbox, 0, 0.25, base.letterbox ?? 0)
  };
}

function sanitizeCaptions(existing, updates) {
  const base = isPlainObject(existing)
    ? existing
    : { enabled: true, style: 'editorial', position: 'lower', scale: 1.0, uppercase: false };
  if (!isPlainObject(updates)) return base;
  return {
    enabled: typeof updates.enabled === 'boolean' ? updates.enabled : base.enabled !== false,
    style: VALID_CAPTION_STYLES.includes(updates.style) ? updates.style : base.style || 'editorial',
    position: VALID_CAPTION_POSITIONS.includes(updates.position) ? updates.position : base.position || 'lower',
    scale: clampNumber(updates.scale, 0.5, 2.0, base.scale ?? 1.0),
    uppercase: typeof updates.uppercase === 'boolean' ? updates.uppercase : Boolean(base.uppercase)
  };
}

function sanitizeAudio(existing, updates) {
  const base = isPlainObject(existing)
    ? existing
    : { track: 'ambient-pulse', customUrl: null, customName: null, volume: 0.72, fadeOut: 1.2 };
  if (!isPlainObject(updates)) return base;

  const customUrlRaw = updates.customUrl !== undefined ? updates.customUrl : base.customUrl;
  const sanitizedCustomUrl =
    typeof customUrlRaw === 'string' && customUrlRaw.trim()
      ? sanitizeMediaUrl(customUrlRaw) || null
      : null;

  const customNameRaw = updates.customName !== undefined ? updates.customName : base.customName;
  const sanitizedCustomName =
    sanitizedCustomUrl && typeof customNameRaw === 'string' && customNameRaw.trim()
      ? customNameRaw.trim().slice(0, 80)
      : null;

  let track = VALID_AUDIO_TRACKS.includes(updates.track) ? updates.track : base.track || 'ambient-pulse';
  if (track === 'custom' && !sanitizedCustomUrl) {
    track = 'ambient-pulse';
  }

  return {
    track,
    customUrl: sanitizedCustomUrl,
    customName: sanitizedCustomName,
    volume: clampNumber(updates.volume, 0, 1, base.volume ?? 0.72),
    fadeOut: clampNumber(updates.fadeOut, 0, 10, base.fadeOut ?? 1.2)
  };
}

export function buildProjectFromTemplate(templateId, customName) {
  const tpl = REEL_TEMPLATES.find((t) => t.id === templateId) || REEL_TEMPLATES[0];
  const now = new Date().toISOString();
  const grade = { ...(GRADE_PRESETS[tpl.gradePreset] || GRADE_PRESETS['kodak-warm']) };
  return {
    id: makeId('proj'),
    name: customName?.trim().slice(0, 100) || tpl.name,
    description: tpl.description,
    aspectRatio: tpl.aspectRatio,
    fps: 30,
    grade,
    captions: {
      enabled: true,
      style: tpl.captionStyle || 'editorial',
      position: 'lower',
      scale: 1.0,
      uppercase: false
    },
    audio: {
      track: tpl.audioTrack || 'ambient-pulse',
      customUrl: null,
      customName: null,
      volume: 0.72,
      fadeOut: 1.2
    },
    scenes: tpl.scenes.map((scene) => ({
      ...scene,
      id: makeId('sc')
    })),
    renders: [],
    createdAt: now,
    updatedAt: now
  };
}

export class StudioStore {
  constructor(dataDir, { maxUploadStorageBytes } = {}) {
    this.dataDir = dataDir;
    this.dbFile = path.join(dataDir, 'studio-db.json');
    this.uploadsDir = path.join(dataDir, 'uploads');
    this.maxUploadStorageBytes =
      Number(maxUploadStorageBytes) ||
      Number(process.env.MAX_UPLOAD_STORAGE_BYTES) ||
      DEFAULT_MAX_UPLOAD_STORAGE_BYTES;
    this.state = null;
    this._writeQueue = Promise.resolve();
  }

  async init() {
    await fs.mkdir(this.uploadsDir, { recursive: true });
    try {
      const raw = await fs.readFile(this.dbFile, 'utf8');
      const parsed = JSON.parse(raw);
      if (!isPlainObject(parsed)) {
        throw new Error('Studio database root must be a JSON object');
      }
      this.state = {
        version: parsed.version || 1,
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        uploads: Array.isArray(parsed.uploads) ? parsed.uploads : []
      };
    } catch (err) {
      if (err.code !== 'ENOENT') {
        throw new Error(`Failed to load studio database at ${this.dbFile}: ${err.message}`, { cause: err });
      }
      const flagship = buildProjectFromTemplate('tpl-editorial-film', 'Tokyo After Rain — Editorial Cut');
      flagship.id = 'proj_tokyo_rain';
      const launch = buildProjectFromTemplate('tpl-product-launch', 'Studio Prime — Launch Reel');
      launch.id = 'proj_studio_launch';
      this.state = {
        version: 1,
        projects: [flagship, launch],
        uploads: []
      };
      await this.persist();
    }
  }

  async persist() {
    const payload = JSON.stringify(this.state, null, 2);
    const tmpFile = `${this.dbFile}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    const run = async () => {
      try {
        await fs.writeFile(tmpFile, payload, 'utf8');
        await fs.rename(tmpFile, this.dbFile);
      } catch (err) {
        await fs.unlink(tmpFile).catch(() => {});
        throw err;
      }
    };
    const op = this._writeQueue.then(run, run);
    // Keep internal queue healthy even if a single write fails
    this._writeQueue = op.catch(() => {});
    return op;
  }

  async _persistWithRollback(snapshot) {
    try {
      await this.persist();
    } catch (err) {
      this.state = snapshot;
      throw err;
    }
  }

  totalUploadBytes() {
    return (this.state?.uploads || []).reduce((sum, u) => sum + (Number(u.sizeBytes) || 0), 0);
  }

  canStoreUpload(sizeBytes) {
    return this.totalUploadBytes() + (Number(sizeBytes) || 0) <= this.maxUploadStorageBytes;
  }

  listProjects() {
    return this.state.projects
      .map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        aspectRatio: p.aspectRatio,
        sceneCount: p.scenes.length,
        totalDuration: Number(
          p.scenes.reduce((sum, s) => sum + (Number(s.duration) || 3), 0).toFixed(1)
        ),
        thumbnail: sanitizeMediaUrl(p.scenes.find((s) => s.mediaType === 'image' && s.mediaUrl)?.mediaUrl || '') || null,
        renderCount: (p.renders || []).length,
        updatedAt: p.updatedAt,
        createdAt: p.createdAt
      }))
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  }

  getProject(id) {
    return this.state.projects.find((p) => p.id === id) || null;
  }

  async createProject({ name, templateId, aspectRatio }) {
    const snapshot = structuredClone(this.state);
    const project = buildProjectFromTemplate(templateId || 'tpl-editorial-film', typeof name === 'string' ? name : undefined);
    if (aspectRatio && VALID_ASPECT_RATIOS.includes(aspectRatio)) {
      project.aspectRatio = aspectRatio;
    }
    this.state.projects.unshift(project);
    await this._persistWithRollback(snapshot);
    return project;
  }

  async updateProject(id, updates) {
    if (!isPlainObject(updates)) return this.getProject(id);
    const idx = this.state.projects.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const snapshot = structuredClone(this.state);
    const existing = this.state.projects[idx];
    const next = {
      ...existing,
      name: typeof updates.name === 'string' && updates.name.trim() ? updates.name.trim().slice(0, 100) : existing.name,
      description: typeof updates.description === 'string' ? updates.description.slice(0, 300) : existing.description,
      aspectRatio: VALID_ASPECT_RATIOS.includes(updates.aspectRatio)
        ? updates.aspectRatio
        : existing.aspectRatio,
      fps: VALID_FPS.includes(Number(updates.fps)) ? Number(updates.fps) : existing.fps,
      grade: sanitizeGrade(existing.grade, updates.grade),
      captions: sanitizeCaptions(existing.captions, updates.captions),
      audio: sanitizeAudio(existing.audio, updates.audio),
      scenes:
        Array.isArray(updates.scenes) && updates.scenes.length > 0
          ? updates.scenes.slice(0, MAX_SCENES_PER_PROJECT).map((sc, i) => {
              const safe = isPlainObject(sc) ? sc : {};
              const rawMediaType = ['image', 'video', 'motion'].includes(safe.mediaType) ? safe.mediaType : 'motion';
              const cleanUrl = sanitizeMediaUrl(safe.mediaUrl);
              const mediaType = rawMediaType !== 'motion' && !cleanUrl ? 'motion' : rawMediaType;
              return {
                id: typeof safe.id === 'string' && safe.id.trim() ? safe.id.trim().slice(0, 40) : makeId('sc'),
                title: String(safe.title || `Scene ${i + 1}`).slice(0, 80),
                mediaType,
                mediaUrl: mediaType === 'motion' ? '' : cleanUrl,
                motionStyle: VALID_MOTION_STYLES.includes(safe.motionStyle) ? safe.motionStyle : 'amber-ember',
                duration: Number(clampNumber(safe.duration, 1.0, 20.0, 3.5).toFixed(1)),
                camera: VALID_CAMERAS.includes(safe.camera) ? safe.camera : 'slow-push',
                transition: VALID_TRANSITIONS.includes(safe.transition) ? safe.transition : 'crossfade',
                headline: String(safe.headline ?? '').slice(0, 80),
                subtitle: String(safe.subtitle ?? '').slice(0, 220),
                overlayPosition: VALID_OVERLAY_POSITIONS.includes(safe.overlayPosition)
                  ? safe.overlayPosition
                  : 'bottom-left',
                accentColor: sanitizeColor(safe.accentColor, '#e85d3f')
              };
            })
          : existing.scenes,
      updatedAt: new Date().toISOString()
    };
    this.state.projects[idx] = next;
    await this._persistWithRollback(snapshot);
    return next;
  }

  async duplicateProject(id) {
    const source = this.getProject(id);
    if (!source) return null;
    const snapshot = structuredClone(this.state);
    const now = new Date().toISOString();
    const copy = structuredClone(source);
    copy.id = makeId('proj');
    copy.name = `${source.name} (Copy)`.slice(0, 100);
    copy.scenes = copy.scenes.map((s) => ({ ...s, id: makeId('sc') }));
    copy.renders = [];
    copy.createdAt = now;
    copy.updatedAt = now;
    this.state.projects.unshift(copy);
    await this._persistWithRollback(snapshot);
    return copy;
  }

  async deleteProject(id) {
    const before = this.state.projects.length;
    if (!this.state.projects.some((p) => p.id === id)) return false;
    const snapshot = structuredClone(this.state);
    this.state.projects = this.state.projects.filter((p) => p.id !== id);
    if (this.state.projects.length === before) return false;
    await this._persistWithRollback(snapshot);
    return true;
  }

  async addRenderRecord(projectId, record) {
    const project = this.getProject(projectId);
    if (!project) return null;
    const safe = isPlainObject(record) ? record : {};
    const snapshot = structuredClone(this.state);

    const rawFormat = typeof safe.format === 'string' ? safe.format.trim().slice(0, 48) : '';
    const format = /^[a-zA-Z0-9/+.,;=\-\s]+$/.test(rawFormat) ? rawFormat : 'video/webm';

    const rawRes = typeof safe.resolution === 'string' ? safe.resolution.trim() : '';
    const resolution = /^\d{2,5}x\d{2,5}$/.test(rawRes) ? rawRes : '720x1280';

    const rawDur = safe.duration ?? safe.durationSec;
    const entry = {
      id: makeId('rnd'),
      format,
      resolution,
      fps: clampNumber(safe.fps, 1, 240, project.fps || 30),
      duration: Number(clampNumber(rawDur, 0, 3600, 0).toFixed(1)),
      sizeBytes: Math.round(clampNumber(safe.sizeBytes, 0, 10 * 1024 * 1024 * 1024, 0)),
      status: 'completed',
      createdAt: new Date().toISOString()
    };
    project.renders = [entry, ...(project.renders || [])].slice(0, 25);
    project.updatedAt = new Date().toISOString();
    await this._persistWithRollback(snapshot);
    return entry;
  }

  listAssets() {
    return [...BUILTIN_ASSETS, ...this.state.uploads];
  }

  async registerUpload(asset) {
    const snapshot = structuredClone(this.state);
    this.state.uploads.unshift(asset);
    await this._persistWithRollback(snapshot);
    return asset;
  }

  async deleteUpload(filename) {
    const asset = this.state.uploads.find((a) => a.filename === filename);
    if (!asset) return false;
    const snapshot = structuredClone(this.state);
    this.state.uploads = this.state.uploads.filter((a) => a.filename !== filename);

    // Clean up any project scenes or custom audio referencing the deleted upload
    const targetUrl = asset.url || `/uploads/${path.basename(filename)}`;
    const now = new Date().toISOString();
    for (const proj of this.state.projects) {
      let modified = false;
      for (const sc of proj.scenes || []) {
        if (sc.mediaUrl === targetUrl) {
          sc.mediaType = 'motion';
          sc.mediaUrl = '';
          modified = true;
        }
      }
      if (proj.audio?.customUrl === targetUrl) {
        proj.audio.customUrl = null;
        proj.audio.customName = null;
        if (proj.audio.track === 'custom') {
          proj.audio.track = 'ambient-pulse';
        }
        modified = true;
      }
      if (modified) {
        proj.updatedAt = now;
      }
    }

    await this._persistWithRollback(snapshot);
    try {
      await fs.unlink(path.join(this.uploadsDir, path.basename(filename)));
    } catch {
      // Ignore if already removed from disk
    }
    return true;
  }

  stats() {
    return {
      projects: this.state?.projects?.length ?? 0,
      uploads: this.state?.uploads?.length ?? 0,
      uploadBytes: this.totalUploadBytes()
    };
  }
}
