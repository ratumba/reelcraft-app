import express from 'express';
import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import { GRADE_PRESETS, PRODUCT_TEMPLATES, REEL_TEMPLATES, STUDIO_MODELS } from './store.js';
import { generateStoryboardFromScript } from './storyboard.js';
import { generateProductVideo, generateVideoFromPrompt } from './generator.js';

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'audio/mp4',
  'audio/webm'
]);

const EXT_MAP = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/webm': '.weba'
};

export function createApiRouter(store) {
  const router = express.Router();

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, store.uploadsDir),
      filename: (_req, file, cb) => {
        const ext = EXT_MAP[file.mimetype] || path.extname(file.originalname) || '.bin';
        const safeBase = file.originalname
          .replace(/\.[^/.]+$/, '')
          .replace(/[^a-zA-Z0-9_-]+/g, '-')
          .slice(0, 32)
          .toLowerCase();
        cb(null, `${safeBase || 'media'}-${crypto.randomBytes(4).toString('hex')}${ext}`);
      }
    }),
    limits: {
      fileSize: 25 * 1024 * 1024 // 25 MB max per upload
    },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_MIME.has(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error(`Unsupported media type: ${file.mimetype}`));
      }
    }
  });

  // Templates, product templates, studio models & grade presets
  router.get('/templates', (_req, res) => {
    res.json({
      templates: REEL_TEMPLATES,
      productTemplates: PRODUCT_TEMPLATES,
      models: STUDIO_MODELS,
      gradePresets: GRADE_PRESETS
    });
  });

  // Projects CRUD
  router.get('/projects', (_req, res) => {
    res.json({ projects: store.listProjects() });
  });

  router.post('/projects', async (req, res, next) => {
    try {
      const { name, templateId, aspectRatio } = req.body || {};
      const project = await store.createProject({ name, templateId, aspectRatio });
      res.status(201).json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.get('/projects/:id', (req, res) => {
    const project = store.getProject(req.params.id);
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }
    res.json({ project });
  });

  router.put('/projects/:id', async (req, res, next) => {
    try {
      const updated = await store.updateProject(req.params.id, req.body || {});
      if (!updated) {
        return res.status(404).json({ error: 'Project not found' });
      }
      res.json({ project: updated });
    } catch (err) {
      next(err);
    }
  });

  router.post('/projects/:id/duplicate', async (req, res, next) => {
    try {
      const copy = await store.duplicateProject(req.params.id);
      if (!copy) {
        return res.status(404).json({ error: 'Project not found' });
      }
      res.status(201).json({ project: copy });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/projects/:id', async (req, res, next) => {
    try {
      const deleted = await store.deleteProject(req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: 'Project not found' });
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Script-to-Storyboard generator
  router.post('/projects/:id/generate-storyboard', async (req, res, next) => {
    try {
      const project = store.getProject(req.params.id);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }
      const { script, mood, useMotionOnly } = req.body || {};
      const availableImages = store
        .listAssets()
        .filter((a) => a.type === 'image')
        .map((a) => a.url);

      const generated = generateStoryboardFromScript({
        script,
        mood,
        useMotionOnly: Boolean(useMotionOnly),
        availableImages
      });

      const nextGrade = GRADE_PRESETS[generated.recommendedGrade] || project.grade;
      const updated = await store.updateProject(project.id, {
        scenes: generated.scenes,
        grade: nextGrade,
        audio: {
          ...project.audio,
          track: generated.recommendedAudio
        },
        captions: {
          ...project.captions,
          style: generated.recommendedCaptionStyle
        }
      });

      res.json({
        project: updated,
        summary: {
          sceneCount: generated.scenes.length,
          totalDuration: generated.totalDuration,
          recommendedGrade: generated.recommendedGrade,
          recommendedAudio: generated.recommendedAudio
        }
      });
    } catch (err) {
      if (err.message?.includes('Script text is required')) {
        return res.status(400).json({ error: err.message });
      }
      next(err);
    }
  });

  // Product Video Generator (Product Photo + Chosen Model + Chosen Template + optional prompt)
  router.post('/projects/:id/generate-product-video', async (req, res, next) => {
    try {
      const project = store.getProject(req.params.id);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }
      const {
        productName,
        productPhotoUrl,
        productTagline,
        priceBadge,
        modelId,
        customModelUrl,
        templateId,
        prompt,
        aspectRatio,
        renameProject = true
      } = req.body || {};

      const generated = generateProductVideo({
        productName,
        productPhotoUrl,
        productTagline,
        priceBadge,
        modelId,
        customModelUrl,
        templateId,
        prompt,
        aspectRatio
      });

      const updated = await store.updateProject(project.id, {
        name: renameProject ? generated.projectName : project.name,
        aspectRatio: generated.aspectRatio,
        scenes: generated.scenes,
        grade: generated.grade,
        audio: {
          ...project.audio,
          track: generated.audioTrack
        },
        captions: {
          ...project.captions,
          enabled: true,
          style: generated.captionStyle
        },
        generationMeta: {
          ...generated.summary,
          generatedAt: new Date().toISOString()
        }
      });

      res.json({
        project: updated,
        summary: generated.summary
      });
    } catch (err) {
      if (err.message?.includes('product photo is required')) {
        return res.status(400).json({ error: err.message });
      }
      next(err);
    }
  });

  // Text-to-Video Generator (Natural-language prompt describing what video to make)
  router.post('/projects/:id/generate-from-prompt', async (req, res, next) => {
    try {
      const project = store.getProject(req.params.id);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }
      const {
        prompt,
        aspectRatio,
        durationPreset,
        stylePreset,
        useMotionOnly,
        productPhotoUrl,
        modelId,
        renameProject = true
      } = req.body || {};

      const generated = generateVideoFromPrompt({
        prompt,
        aspectRatio,
        durationPreset,
        stylePreset,
        useMotionOnly: Boolean(useMotionOnly),
        availableAssets: store.listAssets(),
        productPhotoUrl,
        modelId
      });

      const updated = await store.updateProject(project.id, {
        name: renameProject ? generated.projectName : project.name,
        aspectRatio: generated.aspectRatio,
        scenes: generated.scenes,
        grade: generated.grade,
        audio: {
          ...project.audio,
          track: generated.audioTrack
        },
        captions: {
          ...project.captions,
          enabled: true,
          style: generated.captionStyle
        },
        generationMeta: {
          ...generated.summary,
          generatedAt: new Date().toISOString()
        }
      });

      res.json({
        project: updated,
        summary: generated.summary
      });
    } catch (err) {
      if (err.message?.includes('Please describe')) {
        return res.status(400).json({ error: err.message });
      }
      next(err);
    }
  });

  // Render export history
  router.get('/projects/:id/renders', (req, res) => {
    const project = store.getProject(req.params.id);
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }
    res.json({ renders: project.renders || [] });
  });

  router.post('/projects/:id/renders', async (req, res, next) => {
    try {
      const entry = await store.addRenderRecord(req.params.id, req.body || {});
      if (!entry) {
        return res.status(404).json({ error: 'Project not found' });
      }
      res.status(201).json({ render: entry });
    } catch (err) {
      next(err);
    }
  });

  // Media Asset Library
  router.get('/assets', (_req, res) => {
    res.json({ assets: store.listAssets() });
  });

  router.post('/assets', upload.single('file'), async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No media file uploaded' });
      }
      const mediaType = req.file.mimetype.startsWith('image/')
        ? 'image'
        : req.file.mimetype.startsWith('video/')
          ? 'video'
          : 'audio';

      const asset = {
        id: `upl_${crypto.randomBytes(5).toString('hex')}`,
        name: req.file.originalname.replace(/\.[^/.]+$/, '').slice(0, 60),
        filename: req.file.filename,
        category: 'Uploads',
        type: mediaType,
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        url: `/uploads/${req.file.filename}`,
        builtin: false,
        createdAt: new Date().toISOString()
      };
      await store.registerUpload(asset);
      res.status(201).json({ asset });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/assets/:filename', async (req, res, next) => {
    try {
      const removed = await store.deleteUpload(req.params.filename);
      if (!removed) {
        return res.status(404).json({ error: 'Uploaded asset not found' });
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
