import crypto from 'node:crypto';
import { BUILTIN_ASSETS } from './store.js';

const CAMERA_CYCLE = ['slow-push', 'pan-right', 'pull-out', 'pan-left', 'slow-push'];
const TRANSITION_CYCLE = ['crossfade', 'slide-up', 'crossfade', 'whip-left', 'zoom-in'];
const MOTION_CYCLE = ['amber-ember', 'warm-studio', 'horizon-glow', 'obsidian-beam'];

const MOOD_CONFIG = {
  cinematic: {
    gradePreset: 'kodak-warm',
    audioTrack: 'ambient-pulse',
    captionStyle: 'editorial',
    accentColor: '#e85d3f',
    pacingMultiplier: 1.0
  },
  energetic: {
    gradePreset: 'editorial',
    audioTrack: 'upbeat-cut',
    captionStyle: 'kinetic',
    accentColor: '#f59e0b',
    pacingMultiplier: 0.78
  },
  noir: {
    gradePreset: 'noir',
    audioTrack: 'cinema-drone',
    captionStyle: 'cinema',
    accentColor: '#e85d3f',
    pacingMultiplier: 1.15
  },
  minimal: {
    gradePreset: 'fuji-cool',
    audioTrack: 'lofi-vinyl',
    captionStyle: 'minimal',
    accentColor: '#d97706',
    pacingMultiplier: 0.95
  }
};

function makeSceneId() {
  return `sc_${crypto.randomBytes(5).toString('hex')}`;
}

function extractHeadline(line, idx, total) {
  const cleaned = line.replace(/[^\w\s'-]/g, ' ').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (idx === 0 && words.length >= 2) {
    return words.slice(0, 3).join(' ').toUpperCase();
  }
  if (idx === total - 1 && words.length >= 2) {
    return words.slice(0, 3).join(' ').toUpperCase();
  }
  const significant = words.filter((w) => w.length > 3);
  const picked = (significant.length >= 2 ? significant : words).slice(0, 2);
  return picked.join(' ').toUpperCase() || `SCENE ${idx + 1}`;
}

/**
 * Splits a freeform creator script into timed storyboard scenes with smart camera moves,
 * transitions, visual assignments, and duration pacing based on word count.
 */
export function generateStoryboardFromScript({
  script,
  mood = 'cinematic',
  useMotionOnly = false,
  availableImages = []
}) {
  const normalized = String(script || '').trim();
  if (!normalized) {
    throw new Error('Script text is required to generate a storyboard.');
  }

  const moodCfg = MOOD_CONFIG[mood] || MOOD_CONFIG.cinematic;

  // Split by blank lines, newlines, or sentence boundaries
  let rawBeats = normalized
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (rawBeats.length === 1) {
    rawBeats = normalized
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  // Cap at 10 scenes for tight short-form reels
  const beats = rawBeats.slice(0, 10);
  const imagePool =
    availableImages.length > 0
      ? availableImages
      : BUILTIN_ASSETS.filter((a) => a.type === 'image').map((a) => a.url);

  let imageCursor = 0;
  const scenes = beats.map((line, idx) => {
    const words = line.split(/\s+/).filter(Boolean).length;
    const baseSeconds = Math.max(2.4, Math.min(6.5, 1.8 + words * 0.24));
    const duration = Number((baseSeconds * moodCfg.pacingMultiplier).toFixed(1));
    const hasCustomPrefix = /^\[([^\]]+)\]\s*/.exec(line);
    const titleTag = hasCustomPrefix ? hasCustomPrefix[1].trim() : null;
    const subtitle = hasCustomPrefix ? line.slice(hasCustomPrefix[0].length).trim() : line;

    const useImage = !useMotionOnly && imagePool.length > 0 && idx % 4 !== 3;
    const mediaUrl = useImage ? imagePool[imageCursor++ % imagePool.length] : '';

    return {
      id: makeSceneId(),
      title: titleTag || `Beat ${idx + 1} — ${extractHeadline(subtitle, idx, beats.length)}`,
      mediaType: useImage ? 'image' : 'motion',
      mediaUrl,
      motionStyle: MOTION_CYCLE[idx % MOTION_CYCLE.length],
      duration,
      camera: useImage ? CAMERA_CYCLE[idx % CAMERA_CYCLE.length] : 'static',
      transition: idx === 0 ? 'crossfade' : TRANSITION_CYCLE[idx % TRANSITION_CYCLE.length],
      headline: titleTag ? titleTag.toUpperCase() : extractHeadline(subtitle, idx, beats.length),
      subtitle,
      overlayPosition: idx === beats.length - 1 ? 'center' : 'bottom-left',
      accentColor: moodCfg.accentColor
    };
  });

  return {
    scenes,
    recommendedGrade: moodCfg.gradePreset,
    recommendedAudio: moodCfg.audioTrack,
    recommendedCaptionStyle: moodCfg.captionStyle,
    totalDuration: Number(scenes.reduce((acc, s) => acc + s.duration, 0).toFixed(1))
  };
}
