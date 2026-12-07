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

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export class ReelRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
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
        this._getVideo(scene.mediaUrl);
      }
      if (scene.overlayImageUrl) {
        this._getImage(scene.overlayImageUrl);
      }
    }
  }

  _getImage(url) {
    if (this.imageCache.has(url)) return this.imageCache.get(url);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    this.imageCache.set(url, img);
    return img;
  }

  _getVideo(url) {
    if (this.videoCache.has(url)) return this.videoCache.get(url);
    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.src = url;
    vid.muted = true;
    vid.loop = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    this.videoCache.set(url, vid);
    return vid;
  }

  getTimelineState(project, timeSec) {
    const scenes = project?.scenes || [];
    if (!scenes.length) {
      return { scene: null, prevScene: null, index: 0, localTime: 0, progress: 0, totalDuration: 0 };
    }
    let cursor = 0;
    const totalDuration = scenes.reduce((sum, s) => sum + (Number(s.duration) || 3), 0);
    const clamped = Math.max(0, Math.min(totalDuration - 0.0001, timeSec));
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
    return { scene: scenes[0], prevScene: null, index: 0, localTime: 0, progress: 0, totalDuration };
  }

  renderFrame(project, timeSec, targetCanvas = this.canvas) {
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

    // Build CSS color filter string for GPU-accelerated grading
    const brightness = (1 + (Number(grade.exposure) || 0)).toFixed(3);
    const contrast = (Number(grade.contrast) || 1).toFixed(3);
    const saturate = (Number(grade.saturation) ?? 1).toFixed(3);
    ctx.filter = `brightness(${brightness}) contrast(${contrast}) saturate(${saturate})`;

    if (inTransition && prevScene) {
      // Draw outgoing scene first
      ctx.save();
      this._drawSceneBackdrop(ctx, prevScene, w, h, 1.0, timeSec);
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
      this._drawSceneBackdrop(ctx, scene, w, h, progress, timeSec);
      ctx.restore();
    } else {
      ctx.save();
      this._drawSceneBackdrop(ctx, scene, w, h, progress, timeSec);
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

    // Subtle readability gradient behind captions
    const scrim = ctx.createLinearGradient(0, h * 0.42, 0, h);
    scrim.addColorStop(0, 'rgba(6, 7, 10, 0)');
    scrim.addColorStop(0.55, 'rgba(6, 7, 10, 0.25)');
    scrim.addColorStop(1, 'rgba(6, 7, 10, 0.78)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, h);

    // Radial Lens Vignette
    const vignette = Number(grade.vignette) || 0;
    if (vignette > 0.01) {
      const rad = ctx.createRadialGradient(w * 0.5, h * 0.48, Math.min(w, h) * 0.26, w * 0.5, h * 0.5, Math.max(w, h) * 0.76);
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
    if (letterbox > 0.005) {
      const barH = Math.round(h * letterbox);
      ctx.fillStyle = '#040406';
      ctx.fillRect(0, 0, w, barH);
      ctx.fillRect(0, h - barH, w, barH);
    }

    // Editorial Product / Campaign Badge Pill
    if (scene.badgeText && scene.badgeText.trim()) {
      this._drawBadgePill(ctx, scene, w, h, localTime, letterbox);
    }

    // Kinetic Typography & Captions
    if (project.captions?.enabled !== false) {
      this._drawTypography(ctx, scene, project.captions || {}, w, h, progress, localTime);
    }

    ctx.restore();
    return state;
  }

  _drawSceneBackdrop(ctx, scene, w, h, progress, timeSec) {
    const layout = scene.layout || 'fullscreen';

    if (layout === 'product-stage') {
      this._drawProductStageLayout(ctx, scene, w, h, progress, timeSec);
      return;
    }

    if (layout === 'split-showcase') {
      this._drawSplitShowcaseLayout(ctx, scene, w, h, progress, timeSec);
      return;
    }

    if (layout === 'model-callout') {
      this._drawModelCalloutLayout(ctx, scene, w, h, progress, timeSec);
      return;
    }

    if (scene.mediaType === 'image' && scene.mediaUrl) {
      const img = this._getImage(scene.mediaUrl);
      if (img.complete && img.naturalWidth > 0) {
        this._drawCoverWithCamera(ctx, img, img.naturalWidth, img.naturalHeight, w, h, scene.camera, progress);
        return;
      }
    }

    if (scene.mediaType === 'video' && scene.mediaUrl) {
      const vid = this._getVideo(scene.mediaUrl);
      if (vid.readyState >= 2 && vid.videoWidth > 0) {
        const targetT = vid.duration ? timeSec % vid.duration : 0;
        if (Math.abs(vid.currentTime - targetT) > 0.35 && vid.paused) {
          try {
            vid.currentTime = targetT;
          } catch {
            // ignore seek error
          }
        }
        this._drawCoverWithCamera(ctx, vid, vid.videoWidth, vid.videoHeight, w, h, scene.camera, progress);
        return;
      }
    }

    // Procedural Studio Motion Backdrop
    this._drawMotionBackdrop(ctx, scene.motionStyle || 'amber-ember', w, h, timeSec, progress);
  }

  _drawMediaCard(ctx, img, x, y, cw, ch, radius, { camera = 'slow-push', progress = 0, anchorY = 0.5, sheenPhase = -1, accent = '#e85d3f' } = {}) {
    ctx.save();
    // Deep studio card shadow
    ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
    ctx.shadowBlur = Math.round(Math.min(cw, ch) * 0.14);
    ctx.shadowOffsetY = Math.round(ch * 0.04);
    drawRoundedRect(ctx, x, y, cw, ch, radius);
    ctx.fillStyle = '#101216';
    ctx.fill();
    ctx.restore();

    // Clipped image with smooth camera push
    ctx.save();
    drawRoundedRect(ctx, x, y, cw, ch, radius);
    ctx.clip();

    if (img && img.complete && img.naturalWidth > 0) {
      const t = easeInOutCubic(Math.max(0, Math.min(1, progress)));
      const scale = camera === 'pull-out' ? 1.12 - t * 0.08 : 1.02 + t * 0.08;
      const ratio = Math.max(cw / img.naturalWidth, ch / img.naturalHeight) * scale;
      const dw = img.naturalWidth * ratio;
      const dh = img.naturalHeight * ratio;
      const dx = x + (cw - dw) / 2;
      const dy = y + (ch - dh) * anchorY;
      ctx.drawImage(img, dx, dy, dw, dh);
    }

    // Subtle specular sheen sweep across product card
    if (sheenPhase >= 0) {
      const sweep = ((sheenPhase % 1) * 1.8) - 0.4;
      const gx = x + cw * sweep;
      const sheen = ctx.createLinearGradient(gx - cw * 0.25, y, gx + cw * 0.25, y + ch);
      sheen.addColorStop(0, 'rgba(255, 250, 240, 0)');
      sheen.addColorStop(0.5, 'rgba(255, 250, 240, 0.14)');
      sheen.addColorStop(1, 'rgba(255, 250, 240, 0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(x, y, cw, ch);
    }

    ctx.restore();

    // Hairline glass border rim
    ctx.save();
    drawRoundedRect(ctx, x, y, cw, ch, radius);
    ctx.strokeStyle = 'rgba(255, 248, 240, 0.22)';
    ctx.lineWidth = Math.max(1.2, Math.min(cw, ch) * 0.005);
    ctx.stroke();

    // Subtle accent corner glint on top edge
    ctx.beginPath();
    ctx.moveTo(x + radius, y + 1);
    ctx.lineTo(x + Math.min(cw - radius, radius + cw * 0.24), y + 1);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  _drawProductStageLayout(ctx, scene, w, h, progress, timeSec) {
    // Rich studio backdrop with soft atmospheric tint from product image
    this._drawMotionBackdrop(ctx, scene.motionStyle || 'warm-studio', w, h, timeSec, progress);

    const productUrl = scene.overlayImageUrl || scene.mediaUrl;
    const prodImg = productUrl ? this._getImage(productUrl) : null;

    if (prodImg && prodImg.complete && prodImg.naturalWidth > 0) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      this._drawCoverWithCamera(ctx, prodImg, prodImg.naturalWidth, prodImg.naturalHeight, w, h, 'pull-out', progress);
      ctx.restore();

      // Dark studio atmospheric veil for crisp product contrast
      const veil = ctx.createRadialGradient(w * 0.5, h * 0.4, Math.min(w, h) * 0.08, w * 0.5, h * 0.45, Math.max(w, h) * 0.72);
      veil.addColorStop(0, 'rgba(20, 18, 16, 0.28)');
      veil.addColorStop(1, 'rgba(7, 8, 11, 0.86)');
      ctx.fillStyle = veil;
      ctx.fillRect(0, 0, w, h);
    }

    // Floating spotlight pedestal card in upper-center golden zone
    const isWide = w > h;
    const isSquare = Math.abs(w - h) < 20;
    const cardW = isWide ? h * 0.54 : isSquare ? w * 0.54 : w * 0.72;
    const cardH = isWide ? h * 0.64 : isSquare ? h * 0.56 : h * 0.47;
    const floatY = Math.sin(timeSec * 1.7) * h * 0.008;
    const cardX = (w - cardW) / 2;
    const cardY = (isWide ? h * 0.14 : isSquare ? h * 0.13 : h * 0.16) + floatY;

    // Soft glowing studio rim behind card
    const glow = ctx.createRadialGradient(
      w * 0.5,
      cardY + cardH * 0.52,
      cardW * 0.15,
      w * 0.5,
      cardY + cardH * 0.52,
      cardW * 0.85
    );
    glow.addColorStop(0, `${scene.accentColor || '#e85d3f'}38`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    this._drawMediaCard(ctx, prodImg, cardX, cardY, cardW, cardH, Math.round(Math.min(w, h) * 0.032), {
      camera: scene.camera || 'slow-push',
      progress,
      anchorY: 0.5,
      sheenPhase: progress * 1.15,
      accent: scene.accentColor || '#f59e0b'
    });
  }

  _drawSplitShowcaseLayout(ctx, scene, w, h, progress, timeSec) {
    this._drawMotionBackdrop(ctx, scene.motionStyle || 'warm-studio', w, h, timeSec, progress);

    const modelImg = scene.mediaUrl ? this._getImage(scene.mediaUrl) : null;
    const productImg = scene.overlayImageUrl ? this._getImage(scene.overlayImageUrl) : modelImg;

    const isWide = w > h;
    const padX = Math.round(w * 0.055);
    const gap = Math.round(w * 0.028);
    const colW = (w - padX * 2 - gap) / 2;
    const topY = isWide ? Math.round(h * 0.14) : Math.round(h * 0.15);
    const cardH = isWide ? Math.round(h * 0.56) : Math.round(h * 0.48);
    const radius = Math.round(Math.min(w, h) * 0.026);
    const stagger = isWide ? 0 : Math.round(h * 0.024);

    // Left Editorial Panel: Studio Model (face-safe anchorY = 0.22)
    this._drawMediaCard(ctx, modelImg, padX, topY, colW, cardH, radius, {
      camera: 'slow-push',
      progress,
      anchorY: 0.22,
      accent: scene.accentColor || '#e85d3f'
    });

    // Right Editorial Panel: Product Hero with staggered magazine offset
    this._drawMediaCard(ctx, productImg, padX + colW + gap, topY + stagger, colW, cardH, radius, {
      camera: 'pull-out',
      progress,
      anchorY: 0.5,
      sheenPhase: progress * 1.1,
      accent: '#f59e0b'
    });
  }

  _drawModelCalloutLayout(ctx, scene, w, h, progress, timeSec) {
    // Full-bleed studio model background with portrait-friendly framing
    if (scene.mediaUrl) {
      const modelImg = this._getImage(scene.mediaUrl);
      if (modelImg.complete && modelImg.naturalWidth > 0) {
        this._drawCoverWithCamera(
          ctx,
          modelImg,
          modelImg.naturalWidth,
          modelImg.naturalHeight,
          w,
          h,
          scene.camera || 'slow-push',
          progress,
          0.22
        );
      } else {
        this._drawMotionBackdrop(ctx, scene.motionStyle || 'warm-studio', w, h, timeSec, progress);
      }
    } else {
      this._drawMotionBackdrop(ctx, scene.motionStyle || 'warm-studio', w, h, timeSec, progress);
    }

    // Animated floating Product Callout PiP card in upper-right safe zone
    if (scene.overlayImageUrl) {
      const prodImg = this._getImage(scene.overlayImageUrl);
      const enter = easeInOutCubic(Math.min(1, progress * 3.2));
      const isWide = w > h;
      const pipW = Math.round(isWide ? h * 0.34 : w * 0.31);
      const pipH = Math.round(pipW * 1.24);
      const pad = Math.round(w * 0.06);
      const x = w - pad - pipW + (1 - enter) * 28;
      const y = Math.round(h * (isWide ? 0.13 : 0.11));

      ctx.save();
      ctx.globalAlpha = enter;
      this._drawMediaCard(ctx, prodImg, x, y, pipW, pipH, Math.round(pipW * 0.1), {
        camera: 'slow-push',
        progress,
        anchorY: 0.5,
        sheenPhase: progress,
        accent: scene.accentColor || '#e85d3f'
      });

      // Micro "FEATURED" caption pill on bottom of PiP card
      const tagH = Math.max(18, Math.round(pipW * 0.14));
      const tagW = pipW - 14;
      const tagX = x + 7;
      const tagY = y + pipH - tagH - 7;
      drawRoundedRect(ctx, tagX, tagY, tagW, tagH, 5);
      ctx.fillStyle = 'rgba(10, 11, 15, 0.82)';
      ctx.fill();
      ctx.font = `600 ${Math.max(9, Math.round(tagH * 0.54))}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#faf6ef';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('IN FRAME', tagX + tagW / 2, tagY + tagH / 2 + 0.5);
      ctx.restore();
    }
  }

  _drawBadgePill(ctx, scene, w, h, localTime, letterbox = 0) {
    const label = String(scene.badgeText || '').trim().toUpperCase();
    if (!label) return;
    const enter = easeInOutCubic(Math.min(1, localTime / 0.32));
    const fontSize = Math.max(10, Math.round(Math.min(w, h) * 0.022));
    const padX = Math.round(w * 0.075);
    const barOffset = letterbox > 0.005 ? Math.round(h * letterbox) : 0;
    const y = Math.max(barOffset + 16, Math.round(h * 0.065)) + (1 - enter) * -8;

    ctx.save();
    ctx.globalAlpha = enter;
    ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;
    const textW = ctx.measureText(label).width;
    const pillH = Math.round(fontSize * 2.15);
    const pillW = Math.round(textW + fontSize * 2.4);

    drawRoundedRect(ctx, padX, y, pillW, pillH, pillH / 2);
    ctx.fillStyle = 'rgba(10, 11, 15, 0.76)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 248, 240, 0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Accent indicator dot
    ctx.beginPath();
    ctx.arc(padX + fontSize * 0.9, y + pillH / 2, fontSize * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = scene.accentColor || '#e85d3f';
    ctx.fill();

    ctx.fillStyle = '#faf6ef';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, padX + fontSize * 1.55, y + pillH / 2 + 0.5);
    ctx.restore();
  }

  _drawCoverWithCamera(ctx, media, mw, mh, w, h, camera, progress, anchorY = 0.5) {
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
    const dy = (h - dh) * anchorY + ty;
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

  _drawTypography(ctx, scene, captions, w, h, progress, localTime) {
    const headline = (scene.headline || '').trim();
    const subtitle = (scene.subtitle || '').trim();
    if (!headline && !subtitle) return;

    const style = captions.style || 'editorial';
    const scale = Number(captions.scale) || 1.0;
    const padX = w * 0.085;
    const maxTextW = w - padX * 2;
    const isCenter = scene.overlayPosition === 'center' || captions.position === 'center';
    const isTop = scene.overlayPosition === 'top-left' || captions.position === 'top';

    // Entrance fade & micro slide
    const enterT = Math.min(1, localTime / 0.38);
    const eased = easeInOutCubic(enterT);
    const yOffset = (1 - eased) * 14;

    ctx.save();
    ctx.globalAlpha = eased;
    ctx.textAlign = isCenter ? 'center' : 'left';
    ctx.textBaseline = 'alphabetic';

    const anchorX = isCenter ? w / 2 : padX;
    let baseY = isTop ? h * 0.16 : isCenter ? h * 0.5 : h * 0.77;
    baseY += yOffset;

    const accent = scene.accentColor || '#e85d3f';

    // Headline / Kicker
    if (headline) {
      const headSize = Math.round((w * 0.056) * scale);
      if (style === 'editorial') {
        ctx.font = `600 ${Math.round(headSize * 0.62)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = accent;
        ctx.fillText(headline.toUpperCase(), anchorX, baseY - headSize * 0.9);
      } else if (style === 'kinetic') {
        ctx.font = `700 ${Math.round(headSize * 1.15)}px "Space Grotesk", sans-serif`;
        ctx.fillStyle = '#fff9f0';
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = 16;
        ctx.fillText(headline.toUpperCase(), anchorX, baseY - headSize * 0.75);
        ctx.shadowBlur = 0;
      } else if (style === 'cinema') {
        ctx.font = `500 ${Math.round(headSize * 0.52)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = 'rgba(242,237,228,0.72)';
        ctx.fillText(headline.toUpperCase(), anchorX, baseY - headSize * 0.85);
      } else {
        ctx.font = `600 ${Math.round(headSize * 0.65)}px "Inter", sans-serif`;
        ctx.fillStyle = accent;
        ctx.fillText(headline.toUpperCase(), anchorX, baseY - headSize * 0.85);
      }
    }

    // Subtitle / Main Caption with progressive word highlight
    if (subtitle) {
      const subSize = Math.round((w * 0.052) * scale);
      const lineHeight = Math.round(subSize * 1.28);

      if (style === 'editorial') {
        ctx.font = `400 ${Math.round(subSize * 1.18)}px "Instrument Serif", Georgia, serif`;
      } else if (style === 'kinetic') {
        ctx.font = `700 ${Math.round(subSize * 0.96)}px "Space Grotesk", sans-serif`;
      } else if (style === 'cinema') {
        ctx.font = `400 ${Math.round(subSize * 0.82)}px "Inter", sans-serif`;
      } else {
        ctx.font = `500 ${Math.round(subSize * 0.86)}px "Inter", sans-serif`;
      }

      const displaySub = captions.uppercase ? subtitle.toUpperCase() : subtitle;
      const lines = wrapLines(ctx, displaySub, maxTextW);

      // Cinema subtitle bar pill background
      if (style === 'cinema') {
        lines.forEach((line, idx) => {
          const tw = ctx.measureText(line).width;
          const ly = baseY + idx * lineHeight;
          const bx = isCenter ? anchorX - tw / 2 - 12 : anchorX - 10;
          ctx.fillStyle = 'rgba(8, 9, 12, 0.72)';
          ctx.fillRect(bx, ly - subSize * 0.88, tw + 24, subSize * 1.18);
          ctx.fillStyle = '#f8f5ef';
          ctx.fillText(line, anchorX, ly);
        });
      } else {
        // Word-by-word kinetic emphasis synced to scene progress
        const totalWords = displaySub.split(/\s+/).filter(Boolean).length;
        const activeWordIdx = Math.floor(progress * totalWords);
        let globalWordIdx = 0;

        ctx.shadowColor = 'rgba(0,0,0,0.68)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 2;

        lines.forEach((line, lineIdx) => {
          const ly = baseY + lineIdx * lineHeight;
          if (style === 'kinetic') {
            const words = line.split(' ');
            const totalLineW = ctx.measureText(line).width;
            let cursorX = isCenter ? anchorX - totalLineW / 2 : anchorX;
            ctx.textAlign = 'left';
            words.forEach((word) => {
              const isSpoken = globalWordIdx <= activeWordIdx;
              ctx.fillStyle = globalWordIdx === activeWordIdx ? accent : isSpoken ? '#fffdf8' : 'rgba(255,250,242,0.52)';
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

    const aspect = project.aspectRatio || '9:16';
    const expDim = EXPORT_DIMENSIONS[quality]?.[aspect] || EXPORT_DIMENSIONS['720']['9:16'];
    const offscreen = document.createElement('canvas');
    offscreen.width = expDim.width;
    offscreen.height = expDim.height;

    const fps = Number(project.fps) || 30;
    const totalDuration = project.scenes.reduce((sum, s) => sum + (Number(s.duration) || 3), 0);

    const stream = offscreen.captureStream(fps);
    if (audioEngine && project.audio?.track && project.audio.track !== 'none') {
      const audioTrack = audioEngine.getAudioStreamTrack();
      if (audioTrack) stream.addTrack(audioTrack);
    }

    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp9',
      'video/webm'
    ];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

    const chunks = [];
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: Number(bitrate) || 6000000
    });

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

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
      recorder.onerror = (ev) => reject(ev.error || new Error('Recording failed'));
    });

    recorder.start(250);
    if (audioEngine && project.audio?.track && project.audio.track !== 'none') {
      audioEngine.setVolume(project.audio.volume ?? 0.72);
      audioEngine.start(project.audio.track, 0);
    }

    const startWall = performance.now();
    await new Promise((resolve) => {
      const step = (now) => {
        const elapsed = (now - startWall) / 1000;
        const clamped = Math.min(totalDuration, elapsed);
        this.renderFrame(project, clamped, offscreen);
        if (audioEngine) {
          audioEngine.applyPlaybackEnvelope(clamped, totalDuration, project.audio?.fadeOut ?? 1.2);
        }
        onProgress(Math.min(1, clamped / Math.max(0.1, totalDuration)));
        if (elapsed < totalDuration) {
          requestAnimationFrame(step);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(step);
    });

    if (audioEngine) audioEngine.stop();
    recorder.stop();
    return donePromise;
  }
}
