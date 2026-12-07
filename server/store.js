import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const BUILTIN_ASSETS = [
  {
    id: 'sample-product-serum',
    name: 'Amber Glass Botanical Serum',
    category: 'Product Studio',
    type: 'image',
    url: '/assets/samples/product-serum.jpg',
    builtin: true,
    isProduct: true
  },
  {
    id: 'sample-product-headphones',
    name: 'Obsidian Bronze Headphones',
    category: 'Product Studio',
    type: 'image',
    url: '/assets/samples/product-headphones.jpg',
    builtin: true,
    isProduct: true
  },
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
    builtin: true,
    isProduct: true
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
    builtin: true,
    isProduct: true
  }
];

export const STUDIO_MODELS = [
  {
    id: 'model-aria',
    name: 'Aria Chen',
    role: 'Beauty & Minimal',
    vibe: 'Warm natural sunlit studio editorial',
    url: '/assets/models/aria-beauty.jpg',
    accentColor: '#e85d3f',
    recommendedGrade: 'kodak-warm'
  },
  {
    id: 'model-marcus',
    name: 'Marcus Vance',
    role: 'Tech & Street',
    vibe: 'Moody architectural slate & amber rim',
    url: '/assets/models/marcus-tech.jpg',
    accentColor: '#f59e0b',
    recommendedGrade: 'editorial'
  },
  {
    id: 'model-sofia',
    name: 'Sofia Reyes',
    role: 'Luxury & Fashion',
    vibe: 'Golden hour luxury campaign framing',
    url: '/assets/models/sofia-luxury.jpg',
    accentColor: '#f59e0b',
    recommendedGrade: 'golden-hour'
  },
  {
    id: 'model-kenji',
    name: 'Kenji Sato',
    role: 'Craft & Design',
    vibe: 'Sunlit artisan workshop & industrial design',
    url: '/assets/models/kenji-craft.jpg',
    accentColor: '#e85d3f',
    recommendedGrade: 'kodak-warm'
  },
  {
    id: 'model-none',
    name: 'Product Only',
    role: 'Macro Studio',
    vibe: 'Pure hero product focus with no presenter',
    url: '',
    accentColor: '#f2ede4',
    recommendedGrade: 'editorial'
  }
];

export const PRODUCT_TEMPLATES = [
  {
    id: 'prod-luxury-reveal',
    name: 'Luxury Hero Reveal',
    category: 'Product Ad',
    aspectRatio: '9:16',
    durationLabel: '14s · 4 scenes',
    description: 'Slow-burn cinema lighting with model editorial intro, pedestal spotlight, and luxury CTA.',
    gradePreset: 'golden-hour',
    audioTrack: 'ambient-pulse',
    captionStyle: 'editorial',
    accentColor: '#f59e0b',
    motionStyle: 'warm-studio',
    pacing: 'measured'
  },
  {
    id: 'prod-ugc-unboxing',
    name: 'Creator UGC Spotlight',
    category: 'Social Ad',
    aspectRatio: '9:16',
    durationLabel: '12s · 4 scenes',
    description: 'High-retention creator hook with model callout card, split showcase, and kinetic captions.',
    gradePreset: 'editorial',
    audioTrack: 'upbeat-cut',
    captionStyle: 'kinetic',
    accentColor: '#e85d3f',
    motionStyle: 'amber-ember',
    pacing: 'energetic'
  },
  {
    id: 'prod-minimal-studio',
    name: 'Minimal Studio Lookbook',
    category: 'Lookbook',
    aspectRatio: '9:16',
    durationLabel: '13s · 4 scenes',
    description: 'Clean gallery framing with floating product stage, cool Fuji grading, and minimal typography.',
    gradePreset: 'fuji-cool',
    audioTrack: 'lofi-vinyl',
    captionStyle: 'minimal',
    accentColor: '#f2ede4',
    motionStyle: 'obsidian-beam',
    pacing: 'calm'
  },
  {
    id: 'prod-flash-drop',
    name: 'High-Energy Flash Drop',
    category: 'Launch',
    aspectRatio: '9:16',
    durationLabel: '11s · 5 scenes',
    description: 'Punchy rapid cuts, zoom punches, and bold drop badges built for product launches.',
    gradePreset: 'editorial',
    audioTrack: 'upbeat-cut',
    captionStyle: 'kinetic',
    accentColor: '#e85d3f',
    motionStyle: 'amber-ember',
    pacing: 'fast'
  },
  {
    id: 'prod-widescreen-spot',
    name: '16:9 Brand Commercial',
    category: 'Widescreen',
    aspectRatio: '16:9',
    durationLabel: '15s · 4 scenes',
    description: 'Anamorphic widescreen campaign spot with split model/product framing and cinema subtitles.',
    gradePreset: 'kodak-warm',
    audioTrack: 'cinema-drone',
    captionStyle: 'cinema',
    accentColor: '#f59e0b',
    motionStyle: 'horizon-glow',
    pacing: 'measured'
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

export function buildProjectFromTemplate(templateId, customName) {
  const tpl = REEL_TEMPLATES.find((t) => t.id === templateId) || REEL_TEMPLATES[0];
  const now = new Date().toISOString();
  const grade = { ...(GRADE_PRESETS[tpl.gradePreset] || GRADE_PRESETS['kodak-warm']) };
  return {
    id: makeId('proj'),
    name: customName?.trim() || tpl.name,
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
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.dbFile = path.join(dataDir, 'studio-db.json');
    this.uploadsDir = path.join(dataDir, 'uploads');
    this.state = null;
    this._writeQueue = Promise.resolve();
  }

  async init() {
    await fs.mkdir(this.uploadsDir, { recursive: true });
    try {
      const raw = await fs.readFile(this.dbFile, 'utf8');
      this.state = JSON.parse(raw);
      if (!Array.isArray(this.state.projects)) {
        this.state.projects = [];
      }
      if (!Array.isArray(this.state.uploads)) {
        this.state.uploads = [];
      }
    } catch {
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
    const tmpFile = `${this.dbFile}.tmp`;
    this._writeQueue = this._writeQueue.then(async () => {
      await fs.writeFile(tmpFile, payload, 'utf8');
      await fs.rename(tmpFile, this.dbFile);
    });
    return this._writeQueue;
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
        thumbnail: p.scenes.find((s) => s.mediaType === 'image' && s.mediaUrl)?.mediaUrl || null,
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
    const project = buildProjectFromTemplate(templateId || 'tpl-editorial-film', name);
    if (aspectRatio && ['9:16', '1:1', '16:9'].includes(aspectRatio)) {
      project.aspectRatio = aspectRatio;
    }
    this.state.projects.unshift(project);
    await this.persist();
    return project;
  }

  async updateProject(id, updates) {
    const idx = this.state.projects.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const existing = this.state.projects[idx];
    const next = {
      ...existing,
      name: typeof updates.name === 'string' && updates.name.trim() ? updates.name.trim() : existing.name,
      description: typeof updates.description === 'string' ? updates.description : existing.description,
      aspectRatio: ['9:16', '1:1', '16:9'].includes(updates.aspectRatio)
        ? updates.aspectRatio
        : existing.aspectRatio,
      fps: [24, 30, 60].includes(Number(updates.fps)) ? Number(updates.fps) : existing.fps,
      grade: updates.grade ? { ...existing.grade, ...updates.grade } : existing.grade,
      captions: updates.captions ? { ...existing.captions, ...updates.captions } : existing.captions,
      audio: updates.audio ? { ...existing.audio, ...updates.audio } : existing.audio,
      scenes: Array.isArray(updates.scenes) && updates.scenes.length > 0
        ? updates.scenes.map((sc, i) => ({
            id: sc.id || makeId('sc'),
            title: String(sc.title || `Scene ${i + 1}`).slice(0, 80),
            mediaType: ['image', 'video', 'motion'].includes(sc.mediaType) ? sc.mediaType : 'motion',
            mediaUrl: typeof sc.mediaUrl === 'string' ? sc.mediaUrl : '',
            layout: ['fullscreen', 'product-stage', 'split-showcase', 'model-callout'].includes(sc.layout)
              ? sc.layout
              : 'fullscreen',
            overlayImageUrl: typeof sc.overlayImageUrl === 'string' ? sc.overlayImageUrl : '',
            badgeText: String(sc.badgeText ?? '').slice(0, 48),
            motionStyle: typeof sc.motionStyle === 'string' ? sc.motionStyle : 'amber-ember',
            duration: Math.max(1.0, Math.min(20.0, Number(sc.duration) || 3.5)),
            camera: ['slow-push', 'pull-out', 'pan-left', 'pan-right', 'static'].includes(sc.camera)
              ? sc.camera
              : 'slow-push',
            transition: ['cut', 'crossfade', 'slide-up', 'whip-left', 'zoom-in'].includes(sc.transition)
              ? sc.transition
              : 'crossfade',
            headline: String(sc.headline ?? '').slice(0, 80),
            subtitle: String(sc.subtitle ?? '').slice(0, 220),
            overlayPosition: ['center', 'bottom-left', 'top-left'].includes(sc.overlayPosition)
              ? sc.overlayPosition
              : 'bottom-left',
            accentColor: typeof sc.accentColor === 'string' ? sc.accentColor : '#e85d3f'
          }))
        : existing.scenes,
      generationMeta:
        updates.generationMeta !== undefined ? updates.generationMeta : existing.generationMeta || null,
      updatedAt: new Date().toISOString()
    };
    this.state.projects[idx] = next;
    await this.persist();
    return next;
  }

  async duplicateProject(id) {
    const source = this.getProject(id);
    if (!source) return null;
    const now = new Date().toISOString();
    const copy = structuredClone(source);
    copy.id = makeId('proj');
    copy.name = `${source.name} (Copy)`;
    copy.scenes = copy.scenes.map((s) => ({ ...s, id: makeId('sc') }));
    copy.renders = [];
    copy.createdAt = now;
    copy.updatedAt = now;
    this.state.projects.unshift(copy);
    await this.persist();
    return copy;
  }

  async deleteProject(id) {
    const before = this.state.projects.length;
    this.state.projects = this.state.projects.filter((p) => p.id !== id);
    if (this.state.projects.length === before) return false;
    await this.persist();
    return true;
  }

  async addRenderRecord(projectId, record) {
    const project = this.getProject(projectId);
    if (!project) return null;
    const entry = {
      id: makeId('rnd'),
      format: record.format || 'video/webm',
      resolution: record.resolution || '720x1280',
      fps: Number(record.fps) || project.fps || 30,
      duration: Number(record.duration) || 0,
      sizeBytes: Number(record.sizeBytes) || 0,
      status: 'completed',
      createdAt: new Date().toISOString()
    };
    project.renders = [entry, ...(project.renders || [])].slice(0, 25);
    project.updatedAt = new Date().toISOString();
    await this.persist();
    return entry;
  }

  listAssets() {
    return [...BUILTIN_ASSETS, ...this.state.uploads];
  }

  async registerUpload(asset) {
    this.state.uploads.unshift(asset);
    await this.persist();
    return asset;
  }

  async deleteUpload(filename) {
    const asset = this.state.uploads.find((a) => a.filename === filename);
    if (!asset) return false;
    this.state.uploads = this.state.uploads.filter((a) => a.filename !== filename);
    try {
      await fs.unlink(path.join(this.uploadsDir, path.basename(filename)));
    } catch {
      // Ignore if already removed from disk
    }
    await this.persist();
    return true;
  }

  stats() {
    return {
      projects: this.state?.projects?.length ?? 0,
      uploads: this.state?.uploads?.length ?? 0
    };
  }
}
