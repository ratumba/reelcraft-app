const DIMENSIONS = {
  '9:16': { width: 540, height: 960, label: '1080 × 1920' },
  '1:1': { width: 720, height: 720, label: '1080 × 1080' },
  '16:9': { width: 960, height: 540, label: '1920 × 1080' }
};

const EXPORT_DIMENSIONS = {
  '720': {
    '9:16': { width: 720, height: 1280 },
    '1:1': { width: 720, height: 720 },
    '16:9': { width: 1280, height: 720 }
  },
  '1080': {
    '9:16': { width: 1080, height: 1920 },
    '1:1': { width: 1080, height: 1080 },
    '16:9': { width: 1920, height: 1080 }
  }
};

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

export class ReelRenderer {
  constructor(canvas, { onMediaLoaded = null } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.onMediaLoaded = onMediaLoaded;
    this.imageCache = new Map();
    this.videoCache = new Map();
    this.grainCanvas = this._createGrainTile();
  }

  _createGrainTile() {
    const tile = document.createElement('canvas');
    tile.width = 160;
    tile.height = 160;
    const tctx = tile.getContext('2d');
    const img = tctx.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(Math.random() * 255);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 36;
    }
    tctx.putImageData(img, 0, 0);
    return tile;
  }

  getDimensions(aspectRatio) {
    return DIMENSIONS[aspectRatio] || DIMENSIONS['9:16'];
  }

  resizeForAspect(aspectRatio) {
    const dim = this.getDimensions(aspectRatio);
    if (this.canvas.width !== dim.width || this.canvas.height !== dim.height) {
      this.canvas.width = dim.width;
      this.canvas.height = dim.height;
    }
    return dim;
  }

  preloadProjectMedia(project) {
    if (!project?.scenes) return;
    for (const scene of project.scenes) {
      if (scene.mediaType === 'image' && scene.mediaUrl) {
        this._getImage(scene.mediaUrl);
      } else if (scene.mediaType === 'video' && scene.mediaUrl) {
        this._getVideo(this._videoKey(scene), scene.mediaUrl);
      }
    }
  }

  async waitForProjectMedia(project, timeoutMs = 5000) {
    if (!project?.scenes?.length) return;
    const waiters = [];
    for (const scene of project.scenes) {
      if (scene.mediaType === 'image' && scene.mediaUrl) {
        const img = this._getImage(scene.mediaUrl);
        if (!img.complete) {
          waiters.push(
            new Promise((resolve) => {
              const done = () => resolve();
              img.addEventListener('load', done, { once: true });
              img.addEventListener('error', done, { once: true });
            })
          );
        }
      } else if (scene.mediaType === 'video' && scene.mediaUrl) {
        const vid = this._getVideo(this._videoKey(scene), scene.mediaUrl);
        if (vid.readyState < 2) {
          waiters.push(
            new Promise((resolve) => {
              const done = () => resolve();
              vid.addEventListener('loadeddata', done, { once: true });
              vid.addEventListener('error', done, { once: true });
            })
          );
        }
      }
    }
    if (!waiters.length) return;
    await Promise.race([
      Promise.all(waiters),
      new Promise((resolve) => setTimeout(resolve, timeoutMs))
    ]);
  }

  evictMediaUrl(url) {
    if (!url) return;
    this.imageCache.delete(url);
    for (const [key, vid] of this.videoCache.entries()) {
      if (key.endsWith(`:${url}`)) {
        try {
          vid.pause();
          vid.removeAttribute('src');
          vid.load();
        } catch {
          // ignore
        }
        this.videoCache.delete(key);
      }
    }
  }

  pauseAllVideos() {
    for (const vid of this.videoCache.values()) {
      try {
        if (!vid.paused) vid.pause();
      } catch {
        // ignore
      }
    }
  }

  _videoKey(scene) {
    return `${scene.id || 'scene'}:${scene.mediaUrl}`;
  }

  _getImage(url) {
    if (this.imageCache.has(url)) return this.imageCache.get(url);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.addEventListener('load', () => {
      this.onMediaLoaded?.(url);
    });
    img.addEventListener('error', () => {
      // Evict failed entries so transient errors can be retried
      if (this.imageCache.get(url) === img) {
        this.imageCache.delete(url);
      }
    });
    img.src = url;
    this.imageCache.set(url, img);
    return img;
  }

  _getVideo(cacheKey, url) {
    if (this.videoCache.has(cacheKey)) return this.videoCache.get(cacheKey);
    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.muted = true;
    vid.loop = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.addEventListener('loadeddata', () => {
      this.onMediaLoaded?.(url);
    });
    vid.addEventListener('seeked', () => {
      if (vid.paused) {
        this.onMediaLoaded?.(url);
      }
    });
    vid.addEventListener('error', () => {
      if (this.videoCache.get(cacheKey) === vid) {
        this.videoCache.delete(cacheKey);
      }
    });
    vid.src = url;
    this.videoCache.set(cacheKey, vid);
    return vid;
  }

  getTimelineState(project, timeSec) {
    const scenes = project?.scenes || [];
    if (!scenes.length) {
      return { scene: null, prevScene: null, index: 0, sceneStart: 0, localTime: 0, progress: 0, totalDuration: 0 };
    }
    let cursor = 0;
    const totalDuration = scenes.reduce((sum, s) => sum + (Number(s.duration) || 3), 0);
    const clamped = Math.max(0, Math.min(Math.max(0, totalDuration - 0.0001), timeSec));
    for (let i = 0; i < scenes.length; i += 1) {
      const dur = Number(scenes[i].duration) || 3;
      if (clamped < cursor + dur || i === scenes.length - 1) {
        const localTime = Math.max(0, clamped - cursor);
        return {
          scene: scenes[i],
          prevScene: i > 0 ? scenes[i - 1] : null,
          index: i,
          sceneStart: cursor,
          localTime,
          progress: Math.min(1, localTime / dur),
          totalDuration
        };
      }
      cursor += dur;
    }
    return { scene: scenes[0], prevScene: null, index: 0, sceneStart: 0, localTime: 0, progress: 0, totalDuration };
  }

  renderFrame(project, timeSec, targetCanvas = this.canvas, { isPlaying = false } = {}) {
    const ctx = targetCanvas.getContext('2d', { alpha: false });
    const w = targetCanvas.width;
    const h = targetCanvas.height;

    ctx.save();
    ctx.fillStyle = '#08090c';
    ctx.fillRect(0, 0, w, h);

    const state = this.getTimelineState(project, timeSec);
    if (!state.scene) {
      ctx.restore();
      return state;
    }

    const { scene, prevScene, localTime, progress } = state;
    const grade = project.grade || {};
    const transitionDur = scene.transition === 'cut' ? 0 : 0.45;
    const inTransition = Boolean(prevScene && transitionDur > 0 && localTime < transitionDur);
    const transT = inTransition ? easeInOutCubic(localTime / transitionDur) : 1;

    // Pause inactive video elements so only visible scenes decode/play
    const activeVideoKeys = new Set();
    if (scene.mediaType === 'video' && scene.mediaUrl) {
      activeVideoKeys.add(this._videoKey(scene));
    }
    if (inTransition && prevScene?.mediaType === 'video' && prevScene.mediaUrl) {
      activeVideoKeys.add(this._videoKey(prevScene));
    }
    for (const [key, vid] of this.videoCache.entries()) {
      if (!activeVideoKeys.has(key) && !vid.paused) {
        try {
          vid.pause();
        } catch {
          // ignore
        }
      }
    }

    // Build CSS color filter string safely (avoid NaN breaking the whole filter)
    const expNum = Number(grade.exposure);
    const conNum = Number(grade.contrast);
    const satNum = Number(grade.saturation);
    const brightness = (1 + (Number.isFinite(expNum) ? expNum : 0)).toFixed(3);
    const contrast = (Number.isFinite(conNum) ? conNum : 1).toFixed(3);
    const saturate = (Number.isFinite(satNum) ? satNum : 1).toFixed(3);
    ctx.filter = `brightness(${brightness}) contrast(${contrast}) saturate(${saturate})`;

    if (inTransition && prevScene) {
      const prevDur = Number(prevScene.duration) || 3;
      // Draw outgoing scene first
      ctx.save();
      this._drawSceneBackdrop(ctx, prevScene, w, h, 1.0, timeSec, prevDur, isPlaying);
      ctx.restore();

      // Draw incoming scene with transition transform
      ctx.save();
      if (scene.transition === 'crossfade') {
        ctx.globalAlpha = transT;
      } else if (scene.transition === 'slide-up') {
        ctx.translate(0, (1 - transT) * h * 0.24);
        ctx.globalAlpha = transT;
      } else if (scene.transition === 'whip-left') {
        ctx.translate((1 - transT) * w * 0.35, 0);
        ctx.globalAlpha = Math.min(1, transT * 1.25);
      } else if (scene.transition === 'zoom-in') {
        const s = 1.16 - 0.16 * transT;
        ctx.translate(w / 2, h / 2);
        ctx.scale(s, s);
        ctx.translate(-w / 2, -h / 2);
        ctx.globalAlpha = transT;
      }
      this._drawSceneBackdrop(ctx, scene, w, h, progress, timeSec, localTime, isPlaying);
      ctx.restore();
    } else {
      ctx.save();
      this._drawSceneBackdrop(ctx, scene, w, h, progress, timeSec, localTime, isPlaying);
      ctx.restore();
    }

    ctx.filter = 'none';

    // Color temperature tint
    const warmth = Number(grade.warmth) || 0;
    if (Math.abs(warmth) > 0.005) {
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle =
        warmth > 0
          ? `rgba(255, 168, 86, ${(warmth * 0.9).toFixed(3)})`
          : `rgba(88, 162, 232, ${(Math.abs(warmth) * 0.9).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    const captionsEnabled = project.captions?.enabled !== false;
    const layout = this._resolveTypographyLayout(scene, project.captions || {});

    // Subtle readability gradient behind captions
    if (captionsEnabled && ((scene.headline || '').trim() || (scene.subtitle || '').trim())) {
      if (layout.vertical === 'top') {
        const topScrim = ctx.createLinearGradient(0, 0, 0, h * 0.45);
        topScrim.addColorStop(0, 'rgba(6, 7, 10, 0.72)');
        topScrim.addColorStop(0.55, 'rgba(6, 7, 10, 0.24)');
        topScrim.addColorStop(1, 'rgba(6, 7, 10, 0)');
        ctx.fillStyle = topScrim;
        ctx.fillRect(0, 0, w, h);
      } else {
        const scrim = ctx.createLinearGradient(0, h * 0.42, 0, h);
        scrim.addColorStop(0, 'rgba(6, 7, 10, 0)');
        scrim.addColorStop(0.55, 'rgba(6, 7, 10, 0.25)');
        scrim.addColorStop(1, 'rgba(6, 7, 10, 0.78)');
        ctx.fillStyle = scrim;
        ctx.fillRect(0, 0, w, h);
      }
    }

    // Radial Lens Vignette
    const vignette = Number(grade.vignette) || 0;
    if (vignette > 0.01) {
      const rad = ctx.createRadialGradient(
        w * 0.5,
        h * 0.48,
        Math.min(w, h) * 0.26,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.76
      );
      rad.addColorStop(0, 'rgba(0,0,0,0)');
      rad.addColorStop(1, `rgba(4,4,6,${(vignette * 0.88).toFixed(3)})`);
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, w, h);
    }

    // 35mm Analog Film Grain
    const grain = Number(grade.grain) || 0;
    if (grain > 0.01) {
      ctx.save();
      ctx.globalAlpha = grain * 0.45;
      ctx.globalCompositeOperation = 'overlay';
      const ox = -Math.floor((timeSec * 97) % 80);
      const oy = -Math.floor((timeSec * 61) % 80);
      const pat = ctx.createPattern(this.grainCanvas, 'repeat');
      if (pat) {
        ctx.translate(ox, oy);
        ctx.fillStyle = pat;
        ctx.fillRect(-ox, -oy, w + 160, h + 160);
      }
      ctx.restore();
    }

    // Anamorphic Letterbox Bars
    const letterbox = Number(grade.letterbox) || 0;
    const barH = letterbox > 0.005 ? Math.round(h * letterbox) : 0;
    if (barH > 0) {
      ctx.fillStyle = '#040406';
      ctx.fillRect(0, 0, w, barH);
      ctx.fillRect(0, h - barH, w, barH);
    }

    // Kinetic Typography & Captions
    if (captionsEnabled) {
      this._drawTypography(ctx, scene, project.captions || {}, w, h, progress, localTime, barH, layout);
    }

    ctx.restore();
    return state;
  }

  _resolveTypographyLayout(scene, captions) {
    const pos = scene.overlayPosition;
    if (!pos || pos === 'auto') {
      const zone = captions.position || 'lower';
      if (zone === 'top') return { vertical: 'top', align: 'left' };
      if (zone === 'center') return { vertical: 'center', align: 'center' };
      return { vertical: 'lower', align: 'left' };
    }
    if (pos === 'top-left') return { vertical: 'top', align: 'left' };
    if (pos === 'center') return { vertical: 'center', align: 'center' };
    return { vertical: 'lower', align: 'left' };
  }

  _drawSceneBackdrop(ctx, scene, w, h, progress, timeSec, localTime, isPlaying) {
    if (scene.mediaType === 'image' && scene.mediaUrl) {
      const img = this._getImage(scene.mediaUrl);
      if (img.complete && img.naturalWidth > 0) {
        this._drawCoverWithCamera(ctx, img, img.naturalWidth, img.naturalHeight, w, h, scene.camera, progress);
        return;
      }
    }

    if (scene.mediaType === 'video' && scene.mediaUrl) {
      const vid = this._getVideo(this._videoKey(scene), scene.mediaUrl);
      if (vid.readyState >= 2 && vid.videoWidth > 0) {
        const targetT =
          Number.isFinite(vid.duration) && vid.duration > 0 ? Math.max(0, localTime % vid.duration) : 0;
        if (isPlaying) {
          if (Math.abs(vid.currentTime - targetT) > 0.4 && !vid.seeking) {
            try {
              vid.currentTime = targetT;
            } catch {
              // ignore seek error
            }
          }
          if (vid.paused) {
            vid.play().catch(() => {});
          }
        } else {
          if (!vid.paused) {
            try {
              vid.pause();
            } catch {
              // ignore
            }
          }
          if (Math.abs(vid.currentTime - targetT) > 0.04 && !vid.seeking) {
            try {
              vid.currentTime = targetT;
            } catch {
              // ignore seek error
            }
          }
        }
        this._drawCoverWithCamera(ctx, vid, vid.videoWidth, vid.videoHeight, w, h, scene.camera, progress);
        return;
      }
    }

    // Procedural Studio Motion Backdrop
    this._drawMotionBackdrop(ctx, scene.motionStyle || 'amber-ember', w, h, timeSec, progress);
  }

  _drawCoverWithCamera(ctx, media, mw, mh, w, h, camera, progress) {
    const t = easeInOutCubic(Math.max(0, Math.min(1, progress)));
    let scale = 1.08;
    let tx = 0;
    let ty = 0;

    if (camera === 'slow-push') {
      scale = 1.02 + t * 0.11;
    } else if (camera === 'pull-out') {
      scale = 1.14 - t * 0.11;
    } else if (camera === 'pan-right') {
      scale = 1.12;
      tx = (t - 0.5) * -w * 0.08;
    } else if (camera === 'pan-left') {
      scale = 1.12;
      tx = (t - 0.5) * w * 0.08;
    } else {
      scale = 1.0;
    }

    const coverRatio = Math.max(w / mw, h / mh) * scale;
    const dw = mw * coverRatio;
    const dh = mh * coverRatio;
    const dx = (w - dw) / 2 + tx;
    const dy = (h - dh) / 2 + ty;
    ctx.drawImage(media, dx, dy, dw, dh);
  }

  _drawMotionBackdrop(ctx, style, w, h, timeSec) {
    const palettes = {
      'amber-ember': ['#120c0a', '#521e10', '#e85d3f', '#f59e0b'],
      'warm-studio': ['#141210', '#3d2c1e', '#a97b4c', '#e6c699'],
      'horizon-glow': ['#0d1520', '#2b3e52', '#9c5b3b', '#f2a15e'],
      'obsidian-beam': ['#090a0d', '#191d26', '#2e3645', '#d97706']
    };
    const [c0, c1, c2, c3] = palettes[style] || palettes['amber-ember'];

    const baseGrad = ctx.createLinearGradient(0, 0, w, h);
    baseGrad.addColorStop(0, c0);
    baseGrad.addColorStop(0.55, c1);
    baseGrad.addColorStop(1, c0);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    // Slow drifting cinema light bokeh orbs
    for (let i = 0; i < 4; i += 1) {
      const phase = timeSec * (0.28 + i * 0.07) + i * 1.7;
      const cx = w * (0.5 + 0.34 * Math.sin(phase));
      const cy = h * (0.45 + 0.32 * Math.cos(phase * 0.85));
      const r = Math.max(w, h) * (0.26 + (i % 2) * 0.14);
      const orb = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      orb.addColorStop(0, i % 2 === 0 ? `${c2}66` : `${c3}44`);
      orb.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = orb;
      ctx.fillRect(0, 0, w, h);
    }
  }

  _drawTypography(ctx, scene, captions, w, h, progress, localTime, barH = 0, layout = null) {
    const headline = (scene.headline || '').trim();
    const subtitle = (scene.subtitle || '').trim();
    if (!headline && !subtitle) return;

    const style = captions.style || 'editorial';
    const scale = Number(captions.scale) || 1.0;
    const padX = w * 0.085;
    const maxTextW = w - padX * 2;
    const resolved = layout || this._resolveTypographyLayout(scene, captions);
    const isCenter = resolved.align === 'center';
    const isTop = resolved.vertical === 'top';
    const isMid = resolved.vertical === 'center';

    // Entrance fade & micro slide
    const enterT = Math.min(1, localTime / 0.38);
    const eased = easeInOutCubic(enterT);
    const yOffset = (1 - eased) * 14;

    ctx.save();
    ctx.globalAlpha = eased;
    ctx.textAlign = isCenter ? 'center' : 'left';
    ctx.textBaseline = 'alphabetic';

    const anchorX = isCenter ? w / 2 : padX;
    const accent = scene.accentColor || '#e85d3f';

    // Pre-measure headline lines
    let headFont = '';
    let headColor = accent;
    let headLineH = 0;
    let headLines = [];
    if (headline) {
      const headSize = Math.round(w * 0.056 * scale);
      if (style === 'editorial') {
        const px = Math.round(headSize * 0.62);
        headFont = `600 ${px}px "JetBrains Mono", monospace`;
        headColor = accent;
        headLineH = Math.round(px * 1.32);
      } else if (style === 'kinetic') {
        const px = Math.round(headSize * 1.1);
        headFont = `700 ${px}px "Space Grotesk", sans-serif`;
        headColor = '#fff9f0';
        headLineH = Math.round(px * 1.15);
      } else if (style === 'cinema') {
        const px = Math.round(headSize * 0.52);
        headFont = `500 ${px}px "JetBrains Mono", monospace`;
        headColor = 'rgba(242,237,228,0.72)';
        headLineH = Math.round(px * 1.32);
      } else {
        const px = Math.round(headSize * 0.65);
        headFont = `600 ${px}px "Inter", sans-serif`;
        headColor = accent;
        headLineH = Math.round(px * 1.3);
      }
      ctx.font = headFont;
      headLines = wrapLines(ctx, headline.toUpperCase(), maxTextW);
    }

    // Pre-measure subtitle lines
    const subSize = Math.round(w * 0.052 * scale);
    let subFont = '';
    let subLineH = Math.round(subSize * 1.28);
    let subLines = [];
    let displaySub = '';
    if (subtitle) {
      if (style === 'editorial') {
        subFont = `400 ${Math.round(subSize * 1.18)}px "Instrument Serif", Georgia, serif`;
        subLineH = Math.round(subSize * 1.34);
      } else if (style === 'kinetic') {
        subFont = `700 ${Math.round(subSize * 0.96)}px "Space Grotesk", sans-serif`;
        subLineH = Math.round(subSize * 1.24);
      } else if (style === 'cinema') {
        subFont = `400 ${Math.round(subSize * 0.82)}px "Inter", sans-serif`;
        subLineH = Math.round(subSize * 1.34);
      } else {
        subFont = `500 ${Math.round(subSize * 0.86)}px "Inter", sans-serif`;
        subLineH = Math.round(subSize * 1.26);
      }
      ctx.font = subFont;
      displaySub = captions.uppercase ? subtitle.toUpperCase() : subtitle;
      subLines = wrapLines(ctx, displaySub, maxTextW);
    }

    // Compute total block height and clamp inside safe canvas bounds (respecting letterbox)
    const gapBetween = headLines.length && subLines.length ? Math.round(subSize * 0.45) : 0;
    const headHeight = headLines.length * headLineH;
    const subHeight = subLines.length * subLineH;
    const totalBlockH = headHeight + gapBetween + subHeight;

    const safeTop = barH + Math.round(h * 0.07);
    const safeBottom = h - barH - Math.round(h * 0.07);

    let blockTop;
    if (isTop) {
      blockTop = Math.max(safeTop, Math.round(h * 0.12));
    } else if (isMid) {
      blockTop = Math.round((h - totalBlockH) / 2);
    } else {
      blockTop = Math.round(safeBottom - totalBlockH - h * 0.04);
    }
    blockTop = Math.max(safeTop, Math.min(safeBottom - totalBlockH, blockTop)) + yOffset;

    // Draw Headline
    if (headLines.length) {
      ctx.font = headFont;
      ctx.fillStyle = headColor;
      if (style === 'kinetic') {
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = 16;
      }
      headLines.forEach((line, idx) => {
        const y = blockTop + (idx + 1) * headLineH - headLineH * 0.18;
        ctx.fillText(line, anchorX, y);
      });
      ctx.shadowBlur = 0;
    }

    // Draw Subtitle
    if (subLines.length) {
      ctx.font = subFont;
      const subStartY = blockTop + headHeight + gapBetween;

      if (style === 'cinema') {
        subLines.forEach((line, idx) => {
          const tw = ctx.measureText(line).width;
          const ly = subStartY + (idx + 1) * subLineH - subLineH * 0.22;
          const padPillX = 12;
          const bx = isCenter ? anchorX - tw / 2 - padPillX : anchorX - padPillX;
          ctx.fillStyle = 'rgba(8, 9, 12, 0.72)';
          ctx.fillRect(bx, ly - subSize * 0.85, tw + padPillX * 2, subSize * 1.15);
          ctx.fillStyle = '#f8f5ef';
          ctx.fillText(line, anchorX, ly);
        });
      } else {
        const totalWords = Math.max(1, displaySub.split(/\s+/).filter(Boolean).length);
        const activeWordIdx = Math.min(totalWords - 1, Math.floor(progress * totalWords));
        let globalWordIdx = 0;

        ctx.shadowColor = 'rgba(0,0,0,0.68)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 2;

        subLines.forEach((line, lineIdx) => {
          const ly = subStartY + (lineIdx + 1) * subLineH - subLineH * 0.2;
          if (style === 'kinetic') {
            const words = line.split(' ');
            const totalLineW = ctx.measureText(line).width;
            let cursorX = isCenter ? anchorX - totalLineW / 2 : anchorX;
            ctx.textAlign = 'left';
            words.forEach((word) => {
              const isSpoken = globalWordIdx <= activeWordIdx;
              ctx.fillStyle =
                globalWordIdx === activeWordIdx ? accent : isSpoken ? '#fffdf8' : 'rgba(255,250,242,0.52)';
              ctx.fillText(word, cursorX, ly);
              cursorX += ctx.measureText(`${word} `).width;
              globalWordIdx += 1;
            });
            ctx.textAlign = isCenter ? 'center' : 'left';
          } else {
            ctx.fillStyle = '#faf6ef';
            ctx.fillText(line, anchorX, ly);
          }
        });
      }
    }

    ctx.restore();
  }

  async exportVideo(project, { quality = '720', bitrate = 6000000, audioEngine = null, onProgress = () => {} }) {
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('MediaRecorder is not supported in this browser.');
    }

    const exportProject = structuredClone(project);
    const aspect = exportProject.aspectRatio || '9:16';
    const expDim = EXPORT_DIMENSIONS[quality]?.[aspect] || EXPORT_DIMENSIONS['720']['9:16'];
    const offscreen = document.createElement('canvas');
    offscreen.width = expDim.width;
    offscreen.height = expDim.height;

    const fps = Number(exportProject.fps) || 30;
    const totalDuration = exportProject.scenes.reduce((sum, s) => sum + (Number(s.duration) || 3), 0);
    if (totalDuration <= 0) {
      throw new Error('Project has no scenes to export.');
    }

    // Ensure images, videos, and custom audio are loaded before recording starts
    await this.waitForProjectMedia(exportProject);
    const wantsCustomAudio = exportProject.audio?.track === 'custom' && Boolean(exportProject.audio?.customUrl);
    const wantsAudio = Boolean(
      audioEngine &&
        exportProject.audio?.track &&
        exportProject.audio.track !== 'none' &&
        (exportProject.audio.track !== 'custom' || wantsCustomAudio)
    );
    if (wantsCustomAudio && audioEngine) {
      await audioEngine.preloadCustomAudio(exportProject.audio.customUrl);
    }

    const stream = offscreen.captureStream(fps);
    let hasAudioTrack = false;
    if (wantsAudio) {
      const audioTrack = audioEngine.getAudioStreamTrack();
      if (audioTrack) {
        stream.addTrack(audioTrack);
        hasAudioTrack = true;
      }
    }

    const mimeCandidates = hasAudioTrack
      ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm']
      : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

    const chunks = [];
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: Number(bitrate) || 6000000
    });

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    let recorderFailed = false;
    const donePromise = new Promise((resolve, reject) => {
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType });
        resolve({
          blob,
          mimeType,
          resolution: `${expDim.width}x${expDim.height}`,
          fps,
          duration: Number(totalDuration.toFixed(1))
        });
      };
      recorder.onerror = (ev) => {
        recorderFailed = true;
        reject(ev.error || new Error('Recording failed'));
      };
    });

    // Paint initial frame so stream has valid pixels at t=0
    this.renderFrame(exportProject, 0, offscreen, { isPlaying: true });

    try {
      if (wantsAudio) {
        audioEngine.setExportSilent(true);
        audioEngine.setVolume(exportProject.audio.volume ?? 0.72);
        audioEngine.start(exportProject.audio.track, 0, {
          customUrl: exportProject.audio.customUrl || null
        });
      }

      recorder.start(250);

      const startWall = performance.now();
      const frameIntervalMs = Math.max(10, Math.round(1000 / fps));

      await new Promise((resolve, reject) => {
        let timerId = null;
        const step = () => {
          if (recorderFailed) {
            resolve();
            return;
          }
          try {
            const elapsed = (performance.now() - startWall) / 1000;
            const clamped = Math.min(totalDuration, elapsed);
            this.renderFrame(exportProject, clamped, offscreen, { isPlaying: true });
            if (wantsAudio) {
              audioEngine.applyPlaybackEnvelope(clamped, totalDuration, exportProject.audio?.fadeOut ?? 1.2);
            }
            onProgress(Math.min(1, clamped / Math.max(0.1, totalDuration)));
            if (elapsed < totalDuration) {
              timerId = setTimeout(step, frameIntervalMs);
            } else {
              resolve();
            }
          } catch (err) {
            clearTimeout(timerId);
            reject(err);
          }
        };
        timerId = setTimeout(step, 0);
      });
    } finally {
      this.pauseAllVideos();
      if (audioEngine) {
        audioEngine.stop();
        audioEngine.setExportSilent(false);
      }
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore if already stopped
        }
      }
    }

    return donePromise;
  }
}
