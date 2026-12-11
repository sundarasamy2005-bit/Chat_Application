import { Router } from 'express';
import multer from 'multer';
import { supabaseAdmin } from '../config/supabase.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { reportUserSchema, updateProfileSchema } from '../validators/schemas.js';
import { sanitizeText, validateUploadedFile } from '../utils/sanitize.js';
import { recordAuditLog } from '../utils/audit.js';
import { AppError } from '../middleware/errorHandler.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('id', req.user!.id)
      .single();
    if (error) throw new AppError(404, 'Profile not found');
    res.json({ profile: data });
  } catch (err) {
    next(err);
  }
});

router.patch('/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = updateProfileSchema.parse(req.body);
    const updates: Record<string, string> = {};
    if (body.full_name !== undefined) updates.full_name = sanitizeText(body.full_name);
    if (body.bio !== undefined) updates.bio = sanitizeText(body.bio);
    if (body.username !== undefined) updates.username = body.username;

    const { data, error } = await supabaseAdmin
      .from('profiles')
      .update(updates)
      .eq('id', req.user!.id)
      .select('*')
      .single();

    if (error) throw new AppError(400, error.message);
    await recordAuditLog({
      actorId: req.user!.id,
      action: 'profile.updated',
      targetType: 'profile',
      targetId: req.user!.id,
    });
    res.json({ profile: data });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/me/avatar',
  requireAuth,
  upload.single('avatar'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.file) throw new AppError(400, 'No avatar file uploaded');
      const check = validateUploadedFile(req.file, 5 * 1024 * 1024);
      if (!check.valid || !req.file.mimetype.startsWith('image/')) {
        throw new AppError(400, check.reason || 'Only PNG, JPEG, or WebP images are allowed');
      }

      const ext = req.file.originalname.split('.').pop()?.toLowerCase() || 'png';
      const path = `${req.user!.id}/avatar-${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabaseAdmin.storage
        .from('avatars')
        .upload(path, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: true,
        });

      if (uploadErr) throw new AppError(500, uploadErr.message);

      const { data: pub } = supabaseAdmin.storage.from('avatars').getPublicUrl(path);
      const { data: profile, error: updErr } = await supabaseAdmin
        .from('profiles')
        .update({ avatar_url: pub.publicUrl })
        .eq('id', req.user!.id)
        .select('*')
        .single();

      if (updErr) throw new AppError(500, updErr.message);
      res.json({ profile });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/search', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      res.json({ users: [] });
      return;
    }

    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('id, username, full_name, avatar_url, bio')
      .neq('id', req.user!.id)
      .or(`username.ilike.%${q}%,full_name.ilike.%${q}%`)
      .limit(20);

    if (error) throw new AppError(500, error.message);
    res.json({ users: data || [] });
  } catch (err) {
    next(err);
  }
});

router.get('/:userId', requireAuth, async (req, res, next) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('id, username, full_name, avatar_url, bio, created_at')
      .eq('id', req.params.userId)
      .single();
    if (error || !data) throw new AppError(404, 'User not found');
    res.json({ user: data });
  } catch (err) {
    next(err);
  }
});

router.post('/:userId/block', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const targetId = String(req.params.userId);
    if (targetId === req.user!.id) throw new AppError(400, 'Cannot block yourself');

    const { error } = await supabaseAdmin.from('blocked_users').upsert(
      {
        blocker_id: req.user!.id,
        blocked_id: targetId,
      },
      { onConflict: 'blocker_id,blocked_id' }
    );
    if (error) throw new AppError(400, error.message);

    await recordAuditLog({
      actorId: req.user!.id,
      action: 'user.blocked',
      targetType: 'profile',
      targetId,
    });
    res.status(201).json({ blocked: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:userId/block', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const targetId = String(req.params.userId);
    await supabaseAdmin
      .from('blocked_users')
      .delete()
      .eq('blocker_id', req.user!.id)
      .eq('blocked_id', targetId);
    res.json({ blocked: false });
  } catch (err) {
    next(err);
  }
});

router.post('/:userId/report', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const targetId = String(req.params.userId);
    const { reason } = reportUserSchema.parse(req.body);
    const { error } = await supabaseAdmin.from('user_reports').insert({
      reporter_id: req.user!.id,
      reported_id: targetId,
      reason: sanitizeText(reason),
    });
    if (error) throw new AppError(400, error.message);

    await recordAuditLog({
      actorId: req.user!.id,
      action: 'user.reported',
      targetType: 'profile',
      targetId,
      metadata: { reason: sanitizeText(reason) },
    });
    res.status(201).json({ reported: true });
  } catch (err) {
    next(err);
  }
});

export default router;
