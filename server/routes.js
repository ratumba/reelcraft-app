import express from 'express';
import multer from 'multer';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { GRADE_PRESETS, REEL_TEMPLATES } from './store.js';
import { generateStoryboardFromScript } from './storyboard.js';

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/webm'
]);

const EXT_MAP = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/webm': '.weba'
};

function createRateLimiter({ windowMs = 60_000, max = 60 } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const key = req.ip || 'global';
    const now = Date.now();
    const record = hits.get(key);
    if (!record || now - record.start >= windowMs) {
      hits.set(key, { count: 1, start: now });
      if (hits.size > 1000) {
        for (const [k, v] of hits) {
          if (now - v.start >= windowMs) hits.delete(k);
        }
      }
      return next();
    }
    record.count += 1;
    if (record.count > max) {
      return res.status(429).json({ error: 'Too many requests. Please slow down and try again.' });
    }
    return next();
  };
}

export function createApiRouter(store) {
  const router = express.Router();
  const uploadLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, store.uploadsDir),
      filename: (_req, file, cb) => {
        const ext = EXT_MAP[file.mimetype] || '.bin';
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
        const err = new Error(`Unsupported media type: ${file.mimetype}`);
        err.status = 415;
        cb(err);
      }
    }
  });

  // Templates & grade presets
  router.get('/templates', (_req, res) => {
    res.json({
      templates: REEL_TEMPLATES,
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

  router.post('/assets', uploadLimiter, upload.single('file'), async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No media file uploaded' });
      }
      if (!store.canStoreUpload(req.file.size)) {
        await fs.unlink(req.file.path).catch(() => {});
        return res.status(413).json({
          error: 'Studio upload storage quota exceeded. Delete unused uploads before adding more.'
        });
      }

      const mediaType = req.file.mimetype.startsWith('image/')
        ? 'image'
        : req.file.mimetype.startsWith('video/')
          ? 'video'
          : 'audio';

      const asset = {
        id: `upl_${crypto.randomBytes(5).toString('hex')}`,
        name: req.file.originalname.replace(/\.[^/.]+$/, '').slice(0, 60) || 'Untitled Media',
        filename: req.file.filename,
        category: 'Uploads',
        type: mediaType,
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        url: `/uploads/${req.file.filename}`,
        builtin: false,
        createdAt: new Date().toISOString()
      };
      try {
        await store.registerUpload(asset);
      } catch (persistErr) {
        await fs.unlink(req.file.path).catch(() => {});
        throw persistErr;
      }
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

  // Return 404 JSON for unknown /api/* routes instead of falling through to SPA HTML
  router.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  return router;
}
