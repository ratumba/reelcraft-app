import crypto from 'node:crypto';
import {
  BUILTIN_ASSETS,
  GRADE_PRESETS,
  PRODUCT_TEMPLATES,
  REEL_TEMPLATES,
  STUDIO_MODELS
} from './store.js';

function makeSceneId() {
  return `sc_${crypto.randomBytes(5).toString('hex')}`;
}

function cleanText(value, maxLen = 220) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function titleCase(str) {
  return String(str || '')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Splits a natural-language video description into clean clauses for copy generation.
 */
function extractPromptClauses(prompt) {
  const normalized = cleanText(prompt, 600);
  if (!normalized) return [];
  const raw = normalized
    .split(/(?:[.!?]+|\n+|\s+—\s+|\s+with\s+|\s+featuring\s+|\s+highlighting\s+|\s+showing\s+)/i)
    .map((s) => s.trim().replace(/^[,;:\-–]+\s*/, '').replace(/[,;:\-–]+$/, ''))
    .filter((s) => s.length >= 6);
  return raw.slice(0, 6);
}

/**
 * Extracts a crisp subject/headline title from a freeform video prompt.
 */
function inferTitleFromPrompt(prompt, fallback = 'AI Generated Reel') {
  const cleaned = cleanText(prompt, 160);
  if (!cleaned) return fallback;
  const stripped = cleaned
    .replace(
      /^(please\s+)?(create|make|generate|build|produce|design|craft|direct|shoot|film)\s+(me\s+)?(a|an|the|my|our)?\s*/i,
      ''
    )
    .replace(/\b(\d+\s*[-]?\s*(s|sec|secs|seconds?)|9:16|16:9|1:1|vertical|widescreen|square)\b/gi, '')
    .replace(/^(a|an|the|my|our)\s+/i, '')
    .replace(
      /\b(video|reel|commercial|ad|clip|short|film|teaser|promo|spot)\s+(for|about|of|featuring|showcasing)\s+/i,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();

  const words = stripped
    .replace(/[^\w\s'-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5);

  if (words.length === 0) return fallback;
  return titleCase(words.join(' ')).slice(0, 48);
}

/**
 * Analyzes a natural-language prompt for aspect ratio, duration, grade, soundtrack,
 * caption style, pacing, accent color, and visual cues.
 */
export function analyzePromptDirection(prompt, overrides = {}) {
  const text = String(prompt || '').toLowerCase();

  // Aspect ratio
  let aspectRatio = '9:16';
  if (overrides.aspectRatio && ['9:16', '1:1', '16:9'].includes(overrides.aspectRatio)) {
    aspectRatio = overrides.aspectRatio;
  } else if (/\b(16:9|widescreen|landscape|youtube|cinema|anamorphic|horizontal)\b/.test(text)) {
    aspectRatio = '16:9';
  } else if (/\b(1:1|square|carousel|feed post)\b/.test(text)) {
    aspectRatio = '1:1';
  } else if (/\b(9:16|vertical|tiktok|reels?|shorts?|stories|story)\b/.test(text)) {
    aspectRatio = '9:16';
  }

  // Target total duration
  let targetDuration = 14;
  if (overrides.durationPreset && ['10', '15', '20'].includes(String(overrides.durationPreset))) {
    targetDuration = Number(overrides.durationPreset);
  } else {
    const secMatch = text.match(/\b(\d{1,2})\s*(?:s|sec|secs|second|seconds)\b/);
    if (secMatch) {
      targetDuration = Math.max(8, Math.min(24, Number(secMatch[1])));
    } else if (/\b(fast|snappy|quick|flash|punchy|hype|drop|teaser)\b/.test(text)) {
      targetDuration = 11;
    } else if (/\b(slow|documentary|story|diary|essay|calm|ambient|luxury)\b/.test(text)) {
      targetDuration = 16;
    }
  }

  // Style / Grade detection
  let gradePreset = 'kodak-warm';
  let audioTrack = 'ambient-pulse';
  let captionStyle = 'editorial';
  let accentColor = '#e85d3f';
  let motionStyle = 'amber-ember';
  let pacing = 'measured';
  let moodLabel = 'Cinematic Warm';

  if (overrides.stylePreset && overrides.stylePreset !== 'auto' && GRADE_PRESETS[overrides.stylePreset]) {
    gradePreset = overrides.stylePreset;
  } else if (/\b(noir|monochrome|black\s*(and|&)\s*white|b&w|dark\s+moody|shadow)\b/.test(text)) {
    gradePreset = 'noir';
    audioTrack = 'cinema-drone';
    captionStyle = 'cinema';
    accentColor = '#f2ede4';
    motionStyle = 'obsidian-beam';
    pacing = 'slow';
    moodLabel = 'Noir 35mm';
  } else if (/\b(luxury|golden|sunset|perfume|gold|glamour|resort|mediterranean|jewelry|elegant|prestige)\b/.test(text)) {
    gradePreset = 'golden-hour';
    audioTrack = 'ambient-pulse';
    captionStyle = 'editorial';
    accentColor = '#f59e0b';
    motionStyle = 'warm-studio';
    pacing = 'measured';
    moodLabel = 'Golden Hour Luxury';
  } else if (/\b(energetic|fast|hype|drop|sport|fitness|launch|bold|dynamic|viral|flash|sale|streetwear|upbeat)\b/.test(text)) {
    gradePreset = 'editorial';
    audioTrack = 'upbeat-cut';
    captionStyle = 'kinetic';
    accentColor = '#e85d3f';
    motionStyle = 'amber-ember';
    pacing = 'fast';
    moodLabel = 'Energetic Commercial';
  } else if (/\b(minimal|clean|modern|tech|scandinavian|sleek|calm|skincare|gallery|cool|studio)\b/.test(text)) {
    gradePreset = 'fuji-cool';
    audioTrack = 'lofi-vinyl';
    captionStyle = 'minimal';
    accentColor = '#5ea3a3';
    motionStyle = 'obsidian-beam';
    pacing = 'calm';
    moodLabel = 'Minimal Studio';
  } else if (/\b(coffee|cozy|morning|chill|lofi|lo-fi|artisan|craft|warm|ceramic)\b/.test(text)) {
    gradePreset = 'kodak-warm';
    audioTrack = 'lofi-vinyl';
    captionStyle = 'editorial';
    accentColor = '#f59e0b';
    motionStyle = 'warm-studio';
    pacing = 'calm';
    moodLabel = 'Warm Craft & Chill';
  }

  // Fine-tune audio & caption style based on explicit keywords in prompt
  if (/\b(silent|no music|mute|no audio)\b/.test(text)) {
    audioTrack = 'none';
  } else if (/\b(upbeat|fast|energetic|groove|120\s*bpm|club|hype)\b/.test(text)) {
    audioTrack = 'upbeat-cut';
  } else if (/\b(lofi|lo-fi|chill|vinyl|cozy|relax)\b/.test(text)) {
    audioTrack = 'lofi-vinyl';
  } else if (/\b(drone|epic|dramatic|suspense|cinema|orchestral)\b/.test(text)) {
    audioTrack = 'cinema-drone';
  }

  if (/\b(bold|kinetic|tiktok|punchy|big text)\b/.test(text)) {
    captionStyle = 'kinetic';
  } else if (/\b(subtitle|cinema|movie|documentary|film)\b/.test(text)) {
    captionStyle = 'cinema';
  } else if (/\b(minimal|clean|subtle)\b/.test(text)) {
    captionStyle = 'minimal';
  }

  // If style override was set, harmonize label & companion settings
  if (overrides.stylePreset && overrides.stylePreset !== 'auto' && GRADE_PRESETS[overrides.stylePreset]) {
    const map = {
      'kodak-warm': { label: 'Kodak Warm 35mm', motion: 'warm-studio' },
      'fuji-cool': { label: 'Fuji Cool Minimal', motion: 'obsidian-beam' },
      'golden-hour': { label: 'Golden Hour', motion: 'horizon-glow' },
      noir: { label: 'Noir 35mm', motion: 'obsidian-beam' },
      editorial: { label: 'Editorial Bold', motion: 'amber-ember' },
      clean: { label: 'Clean Neutral', motion: 'warm-studio' }
    };
    moodLabel = map[overrides.stylePreset]?.label || moodLabel;
    motionStyle = map[overrides.stylePreset]?.motion || motionStyle;
  }

  const isCommercial =
    /\b(product|brand|shop|launch|drop|sale|commercial|ad|skincare|serum|perfume|headphone|audio|watch|shoe|sneaker|bottle|coffee|gadget|buy|order)\b/.test(
      text
    );

  return {
    aspectRatio,
    targetDuration,
    gradePreset,
    audioTrack,
    captionStyle,
    accentColor,
    motionStyle,
    pacing,
    moodLabel,
    isCommercial
  };
}

/**
 * Picks the most relevant visual assets for a text-to-video prompt.
 */
function selectAssetsForPrompt(prompt, availableAssets = [], explicitProductUrl = '', explicitModelUrl = '') {
  const text = String(prompt || '').toLowerCase();
  const images = (availableAssets.length ? availableAssets : BUILTIN_ASSETS).filter((a) => a.type === 'image');

  const scored = images.map((asset) => {
    let score = asset.builtin ? 1 : 4; // prioritize user uploads slightly
    const haystack = `${asset.name} ${asset.category || ''} ${asset.url}`.toLowerCase();

    const rules = [
      { re: /\b(serum|skincare|beauty|bottle|glow|perfume|cosmetic|spa|dropper)\b/, match: 'serum' },
      { re: /\b(headphone|audio|music|sound|tech|gadget|speaker|wireless|earphone)\b/, match: 'headphones' },
      { re: /\b(coffee|espresso|latte|pour|morning|cafe|ceramic|tea|brew)\b/, match: 'coffee' },
      { re: /\b(tokyo|shibuya|rain|night|neon|city|street|alley|lantern|noir|urban)\b/, match: 'tokyo' },
      { re: /\b(coast|ocean|beach|drive|road|travel|sunset|golden|highway|car|summer)\b/, match: 'coastal' },
      { re: /\b(camera|lens|film|cinema|studio|maker|creator|gear|optics|photo)\b/, match: 'lens' }
    ];

    for (const rule of rules) {
      if (rule.re.test(text) && haystack.includes(rule.match)) {
        score += 12;
      }
    }

    // Direct token overlap with uploaded asset names
    const tokens = text.split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
    for (const tok of tokens) {
      if (haystack.includes(tok)) score += 6;
    }

    return { url: asset.url, score, asset };
  });

  scored.sort((a, b) => b.score - a.score);
  const picked = [];

  if (explicitProductUrl) picked.push(explicitProductUrl);
  if (explicitModelUrl && !picked.includes(explicitModelUrl)) picked.push(explicitModelUrl);

  for (const item of scored) {
    if (!picked.includes(item.url)) {
      picked.push(item.url);
    }
    if (picked.length >= 5) break;
  }

  return picked;
}

/**
 * Feature 1: Generates a multi-scene Product Video from a Product Photo,
 * Chosen Studio Model, Chosen Template, and optional text direction prompt.
 */
export function generateProductVideo({
  productName,
  productPhotoUrl,
  productTagline = '',
  priceBadge = '',
  modelId = 'model-aria',
  customModelUrl = '',
  templateId = 'prod-luxury-reveal',
  prompt = '',
  aspectRatio = ''
}) {
  const cleanPhoto = cleanText(productPhotoUrl, 400);
  if (!cleanPhoto) {
    throw new Error('A product photo is required to generate a product video.');
  }

  const template =
    PRODUCT_TEMPLATES.find((t) => t.id === templateId) ||
    REEL_TEMPLATES.find((t) => t.id === templateId) ||
    PRODUCT_TEMPLATES[0];

  const studioModel = STUDIO_MODELS.find((m) => m.id === modelId) || STUDIO_MODELS[0];
  const modelUrl = cleanText(customModelUrl, 400) || (modelId === 'model-none' ? '' : studioModel.url);
  const hasModel = Boolean(modelUrl);
  const modelDisplayName = customModelUrl
    ? 'Custom Talent'
    : studioModel?.name || 'Product Only';

  const cleanProductName =
    cleanText(productName, 60) || inferTitleFromPrompt(prompt, 'Signature Product');
  const cleanTagline = cleanText(productTagline, 160);
  const cleanBadge = cleanText(priceBadge, 44);
  const cleanPrompt = cleanText(prompt, 500);

  // Use prompt analysis to let the user's description refine look/copy while honoring template defaults
  const promptHints = cleanPrompt ? analyzePromptDirection(cleanPrompt) : null;
  const resolvedAspect =
    aspectRatio && ['9:16', '1:1', '16:9'].includes(aspectRatio)
      ? aspectRatio
      : promptHints && /\b(16:9|1:1|9:16|widescreen|square|vertical)\b/i.test(cleanPrompt)
        ? promptHints.aspectRatio
        : template.aspectRatio || '9:16';

  const gradePreset =
    promptHints && /\b(noir|monochrome|golden|sunset|cool|minimal|kodak|vintage)\b/i.test(cleanPrompt)
      ? promptHints.gradePreset
      : template.gradePreset || studioModel.recommendedGrade || 'kodak-warm';

  const audioTrack =
    promptHints && /\b(upbeat|lofi|lo-fi|chill|drone|epic|silent|no music|ambient)\b/i.test(cleanPrompt)
      ? promptHints.audioTrack
      : template.audioTrack || 'ambient-pulse';

  const captionStyle = template.captionStyle || promptHints?.captionStyle || 'editorial';
  const accentColor = template.accentColor || studioModel.accentColor || '#e85d3f';
  const motionStyle = template.motionStyle || 'warm-studio';

  // Extract custom story beats from user prompt if provided
  const clauses = extractPromptClauses(cleanPrompt);
  const hookSubtitle =
    clauses[0] ||
    cleanTagline ||
    `Meet ${cleanProductName} — crafted for effortless everyday elevation.`;
  const detailSubtitle =
    clauses[1] ||
    cleanTagline ||
    `Precision finish, tactile materials, and studio-grade detail in every angle.`;
  const lifestyleSubtitle =
    clauses[2] ||
    (hasModel
      ? `Styled with ${modelDisplayName} to show how ${cleanProductName} moves with your day.`
      : `Designed to stand out from the very first glance.`);
  const ctaSubtitle =
    clauses[3] ||
    (cleanBadge
      ? `${cleanProductName} · ${cleanBadge} — Available now.`
      : `Experience ${cleanProductName} today. Link in bio.`);

  const upperName = cleanProductName.toUpperCase().slice(0, 26);
  const heroBadge = cleanBadge || `${upperName.slice(0, 18)} · NEW`;

  const isFast = template.id === 'prod-flash-drop' || template.pacing === 'fast';
  const isUgc = template.id === 'prod-ugc-unboxing';
  const isMinimal = template.id === 'prod-minimal-studio';
  const isWidescreen = template.id === 'prod-widescreen-spot' || resolvedAspect === '16:9';

  const scenes = [];

  if (isFast) {
    // 5-scene high-energy flash drop template
    scenes.push(
      {
        id: makeSceneId(),
        title: `Hook — ${cleanProductName}`,
        mediaType: 'image',
        mediaUrl: hasModel ? modelUrl : cleanPhoto,
        layout: hasModel ? 'model-callout' : 'product-stage',
        overlayImageUrl: cleanPhoto,
        badgeText: cleanBadge || 'JUST DROPPED',
        motionStyle,
        duration: 2.0,
        camera: 'slow-push',
        transition: 'zoom-in',
        headline: 'NEW DROP',
        subtitle: hookSubtitle,
        overlayPosition: 'bottom-left',
        accentColor
      },
      {
        id: makeSceneId(),
        title: 'Product Macro Hero',
        mediaType: 'image',
        mediaUrl: cleanPhoto,
        layout: 'product-stage',
        overlayImageUrl: cleanPhoto,
        badgeText: upperName.slice(0, 22),
        motionStyle,
        duration: 2.2,
        camera: 'slow-push',
        transition: 'whip-left',
        headline: upperName,
        subtitle: detailSubtitle,
        overlayPosition: 'bottom-left',
        accentColor
      },
      {
        id: makeSceneId(),
        title: hasModel ? `Model Pairing — ${modelDisplayName}` : 'Studio Silhouette',
        mediaType: 'image',
        mediaUrl: hasModel ? modelUrl : cleanPhoto,
        layout: hasModel ? 'split-showcase' : 'fullscreen',
        overlayImageUrl: cleanPhoto,
        badgeText: hasModel ? `FEAT. ${modelDisplayName.split(' ')[0].toUpperCase()}` : 'STUDIO EDITION',
        motionStyle,
        duration: 2.3,
        camera: 'pan-right',
        transition: 'slide-up',
        headline: hasModel ? 'IN THE FRAME' : 'PURE FORM',
        subtitle: lifestyleSubtitle,
        overlayPosition: 'bottom-left',
        accentColor
      },
      {
        id: makeSceneId(),
        title: 'Kinetic Feature Cut',
        mediaType: 'image',
        mediaUrl: cleanPhoto,
        layout: 'fullscreen',
        overlayImageUrl: '',
        badgeText: cleanBadge || 'LIMITED RUN',
        motionStyle,
        duration: 2.0,
        camera: 'pull-out',
        transition: 'zoom-in',
        headline: 'BUILT TO STAND OUT',
        subtitle: cleanTagline || 'Engineered detail you can feel immediately.',
        overlayPosition: 'center',
        accentColor
      },
      {
        id: makeSceneId(),
        title: 'Drop CTA Packshot',
        mediaType: 'image',
        mediaUrl: cleanPhoto,
        layout: 'product-stage',
        overlayImageUrl: cleanPhoto,
        badgeText: heroBadge,
        motionStyle,
        duration: 2.6,
        camera: 'slow-push',
        transition: 'crossfade',
        headline: 'SHOP THE DROP',
        subtitle: ctaSubtitle,
        overlayPosition: 'bottom-left',
        accentColor
      }
    );
  } else {
    // 4-scene sculpted commercial flow tailored to template + model + product
    const durations = isUgc
      ? [2.8, 3.0, 3.2, 3.0]
      : isMinimal
        ? [3.2, 3.4, 3.2, 3.2]
        : isWidescreen
          ? [3.8, 3.8, 3.8, 3.6]
          : [3.4, 3.6, 3.6, 3.4];

    scenes.push(
      {
        id: makeSceneId(),
        title: hasModel ? `Opening — ${modelDisplayName}` : `Opening — ${cleanProductName}`,
        mediaType: 'image',
        mediaUrl: hasModel ? modelUrl : cleanPhoto,
        layout: hasModel ? 'model-callout' : 'product-stage',
        overlayImageUrl: cleanPhoto,
        badgeText: cleanBadge || (isUgc ? 'CREATOR PICK' : 'INTRODUCING'),
        motionStyle,
        duration: durations[0],
        camera: isUgc ? 'slow-push' : 'pan-right',
        transition: isUgc ? 'zoom-in' : 'crossfade',
        headline: isUgc ? 'WAIT UNTIL YOU SEE THIS' : `INTRODUCING ${upperName}`.slice(0, 34),
        subtitle: hookSubtitle,
        overlayPosition: 'bottom-left',
        accentColor
      },
      {
        id: makeSceneId(),
        title: 'Hero Product Spotlight',
        mediaType: 'image',
        mediaUrl: cleanPhoto,
        layout: 'product-stage',
        overlayImageUrl: cleanPhoto,
        badgeText: upperName.slice(0, 24),
        motionStyle,
        duration: durations[1],
        camera: 'slow-push',
        transition: isUgc ? 'whip-left' : 'crossfade',
        headline: upperName,
        subtitle: detailSubtitle,
        overlayPosition: 'bottom-left',
        accentColor
      },
      {
        id: makeSceneId(),
        title: hasModel ? `Editorial Pairing — ${modelDisplayName}` : 'Macro Craft Detail',
        mediaType: 'image',
        mediaUrl: hasModel ? modelUrl : cleanPhoto,
        layout: hasModel ? 'split-showcase' : 'fullscreen',
        overlayImageUrl: cleanPhoto,
        badgeText: hasModel ? `${modelDisplayName.split(' ')[0].toUpperCase()} × STUDIO` : 'MACRO DETAIL',
        motionStyle,
        duration: durations[2],
        camera: 'pull-out',
        transition: 'slide-up',
        headline: isMinimal ? 'DESIGNED FOR DAILY RITUAL' : 'MADE FOR EVERY MOMENT',
        subtitle: lifestyleSubtitle,
        overlayPosition: 'bottom-left',
        accentColor
      },
      {
        id: makeSceneId(),
        title: 'Closing Packshot & Offer',
        mediaType: 'image',
        mediaUrl: cleanPhoto,
        layout: 'product-stage',
        overlayImageUrl: cleanPhoto,
        badgeText: heroBadge,
        motionStyle,
        duration: durations[3],
        camera: 'slow-push',
        transition: 'crossfade',
        headline: cleanBadge ? cleanBadge.toUpperCase() : 'AVAILABLE NOW',
        subtitle: ctaSubtitle,
        overlayPosition: 'bottom-left',
        accentColor
      }
    );
  }

  const totalDuration = Number(scenes.reduce((acc, s) => acc + s.duration, 0).toFixed(1));
  const grade = { ...(GRADE_PRESETS[gradePreset] || GRADE_PRESETS['kodak-warm']) };
  if (isWidescreen && grade.letterbox === 0) {
    grade.letterbox = 0.06;
  }

  return {
    projectName: `${cleanProductName} — ${template.name}`,
    aspectRatio: resolvedAspect,
    grade,
    audioTrack,
    captionStyle,
    scenes,
    totalDuration,
    summary: {
      mode: 'product-video',
      productName: cleanProductName,
      modelName: modelDisplayName,
      templateName: template.name,
      aspectRatio: resolvedAspect,
      sceneCount: scenes.length,
      totalDuration,
      recommendedGrade: gradePreset,
      recommendedAudio: audioTrack,
      recommendedCaptionStyle: captionStyle,
      promptUsed: cleanPrompt || null
    }
  };
}

/**
 * Feature 2: Generates a complete playable video reel from a freeform natural-language
 * text description of what kind of video the user wants to make.
 */
export function generateVideoFromPrompt({
  prompt,
  aspectRatio = 'auto',
  durationPreset = 'auto',
  stylePreset = 'auto',
  useMotionOnly = false,
  availableAssets = [],
  productPhotoUrl = '',
  modelId = ''
}) {
  const cleanPrompt = cleanText(prompt, 800);
  if (!cleanPrompt) {
    throw new Error('Please describe the kind of video you want to make.');
  }

  const dir = analyzePromptDirection(cleanPrompt, {
    aspectRatio: aspectRatio === 'auto' ? undefined : aspectRatio,
    durationPreset: durationPreset === 'auto' ? undefined : durationPreset,
    stylePreset: stylePreset === 'auto' ? undefined : stylePreset
  });

  const projectTitle = inferTitleFromPrompt(cleanPrompt, 'Prompt Studio Cut');
  const clauses = extractPromptClauses(cleanPrompt);
  const chosenModel = modelId ? STUDIO_MODELS.find((m) => m.id === modelId) : null;
  const modelUrl = chosenModel?.url || '';
  const cleanProductUrl = cleanText(productPhotoUrl, 400);

  const visualPool = useMotionOnly
    ? []
    : selectAssetsForPrompt(cleanPrompt, availableAssets, cleanProductUrl, modelUrl);

  const sceneCount = dir.targetDuration <= 11 ? 4 : dir.targetDuration >= 18 ? 5 : 4;
  const perSceneDur = Number(Math.max(2.0, Math.min(5.2, dir.targetDuration / sceneCount)).toFixed(1));

  const cameraCycle =
    dir.pacing === 'fast'
      ? ['slow-push', 'pull-out', 'pan-right', 'slow-push', 'pull-out']
      : ['slow-push', 'pan-right', 'pull-out', 'pan-left', 'slow-push'];
  const transitionCycle =
    dir.pacing === 'fast'
      ? ['zoom-in', 'whip-left', 'slide-up', 'zoom-in', 'crossfade']
      : ['crossfade', 'crossfade', 'slide-up', 'crossfade', 'crossfade'];
  const motionCycle = [dir.motionStyle, 'warm-studio', 'horizon-glow', 'obsidian-beam', 'amber-ember'];

  const upperTitle = projectTitle.toUpperCase().slice(0, 28);

  const defaultArc = dir.isCommercial
    ? [
        {
          title: 'Hook — First Impression',
          headline: upperTitle,
          subtitle: clauses[0] || cleanPrompt.slice(0, 120)
        },
        {
          title: 'Hero Focus',
          headline: 'CRAFTED IN DETAIL',
          subtitle: clauses[1] || `Designed to capture attention from the opening frame.`
        },
        {
          title: 'Atmosphere & Story',
          headline: dir.moodLabel.toUpperCase(),
          subtitle: clauses[2] || `Balanced lighting, kinetic pacing, and signature visual tone.`
        },
        {
          title: 'Feature Beat',
          headline: 'SIGNATURE FEEL',
          subtitle: clauses[3] || `Every cut tuned for modern social feeds and big-screen clarity.`
        },
        {
          title: 'Closing Slate',
          headline: 'DISCOVER MORE',
          subtitle: clauses[clauses.length - 1] || `${projectTitle} — Made in ReelCraft Studio.`
        }
      ]
    : [
        {
          title: 'Opening Frame',
          headline: upperTitle,
          subtitle: clauses[0] || cleanPrompt.slice(0, 120)
        },
        {
          title: 'Rising Atmosphere',
          headline: dir.moodLabel.toUpperCase(),
          subtitle: clauses[1] || `Every frame carries the texture and rhythm of the story.`
        },
        {
          title: 'Centerpiece Beat',
          headline: 'IN MOTION',
          subtitle: clauses[2] || `Composed with cinema color grading and dynamic camera movement.`
        },
        {
          title: 'Detail Study',
          headline: 'CLOSER LOOK',
          subtitle: clauses[3] || `Light, motion, and typography locked cleanly to the score.`
        },
        {
          title: 'End Card',
          headline: upperTitle,
          subtitle: clauses[clauses.length - 1] || `Directed from your text prompt in ReelCraft Studio.`
        }
      ];

  // Pick 4 or 5 beats while always keeping opening and closing slate
  const selectedArc =
    sceneCount === 4
      ? [defaultArc[0], defaultArc[1], defaultArc[2], defaultArc[4]]
      : defaultArc;

  const scenes = selectedArc.map((beat, idx) => {
    const hasVisual = !useMotionOnly && visualPool.length > 0;
    const mediaUrl = hasVisual ? visualPool[idx % visualPool.length] : '';
    const isLast = idx === selectedArc.length - 1;

    let layout = 'fullscreen';
    let overlayImageUrl = '';
    let badgeText = '';

    if (cleanProductUrl && hasVisual) {
      if (idx === 0 && modelUrl) {
        layout = 'model-callout';
        overlayImageUrl = cleanProductUrl;
        badgeText = upperTitle.slice(0, 22);
      } else if (idx === 1 || isLast) {
        layout = 'product-stage';
        overlayImageUrl = cleanProductUrl;
        badgeText = isLast ? 'AVAILABLE NOW' : upperTitle.slice(0, 22);
      } else if (idx === 2 && modelUrl) {
        layout = 'split-showcase';
        overlayImageUrl = cleanProductUrl;
      }
    } else if (dir.isCommercial && hasVisual && (idx === 1 || isLast)) {
      layout = 'product-stage';
      overlayImageUrl = mediaUrl;
      badgeText = isLast ? 'FEATURED' : dir.moodLabel.toUpperCase().slice(0, 20);
    }

    return {
      id: makeSceneId(),
      title: beat.title,
      mediaType: hasVisual ? 'image' : 'motion',
      mediaUrl: layout === 'product-stage' && cleanProductUrl ? cleanProductUrl : mediaUrl,
      layout,
      overlayImageUrl,
      badgeText,
      motionStyle: motionCycle[idx % motionCycle.length],
      duration: perSceneDur,
      camera: hasVisual ? cameraCycle[idx % cameraCycle.length] : 'static',
      transition: idx === 0 ? 'crossfade' : transitionCycle[idx % transitionCycle.length],
      headline: beat.headline,
      subtitle: beat.subtitle,
      overlayPosition: isLast && layout === 'fullscreen' ? 'center' : 'bottom-left',
      accentColor: dir.accentColor
    };
  });

  const totalDuration = Number(scenes.reduce((acc, s) => acc + s.duration, 0).toFixed(1));
  const grade = { ...(GRADE_PRESETS[dir.gradePreset] || GRADE_PRESETS['kodak-warm']) };
  if (dir.aspectRatio === '16:9' && grade.letterbox === 0) {
    grade.letterbox = 0.06;
  }

  return {
    projectName: projectTitle,
    aspectRatio: dir.aspectRatio,
    grade,
    audioTrack: dir.audioTrack,
    captionStyle: dir.captionStyle,
    scenes,
    totalDuration,
    summary: {
      mode: 'text-to-video',
      title: projectTitle,
      moodLabel: dir.moodLabel,
      aspectRatio: dir.aspectRatio,
      sceneCount: scenes.length,
      totalDuration,
      recommendedGrade: dir.gradePreset,
      recommendedAudio: dir.audioTrack,
      recommendedCaptionStyle: dir.captionStyle,
      promptUsed: cleanPrompt
    }
  };
}
