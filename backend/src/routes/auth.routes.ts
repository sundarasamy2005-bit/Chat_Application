import { Router } from 'express';
import { supabaseAdmin } from '../config/supabase.js';
import { usernameQuerySchema } from '../validators/schemas.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';

const router = Router();

router.get('/check-username', async (req, res, next) => {
  try {
    const { username } = usernameQuerySchema.parse(req.query);
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('username', username)
      .maybeSingle();

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    res.json({ username, available: !data });
  } catch (err) {
    next(err);
  }
});

router.get('/session', requireAuth, async (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

router.post('/sync-profile', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const updates: Record<string, string> = {};
    if (typeof req.body?.username === 'string' && /^[a-z0-9_]{3,24}$/.test(req.body.username)) {
      updates.username = req.body.username;
    }
    if (typeof req.body?.full_name === 'string' && req.body.full_name.trim()) {
      updates.full_name = req.body.full_name.trim();
    }
    if (typeof req.body?.avatar_url === 'string' && req.body.avatar_url.trim()) {
      updates.avatar_url = req.body.avatar_url.trim();
    }

    if (Object.keys(updates).length > 0) {
      const { data } = await supabaseAdmin
        .from('profiles')
        .update(updates)
        .eq('id', req.user!.id)
        .select('*')
        .single();
      res.json({ profile: data });
      return;
    }

    const { data } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('id', req.user!.id)
      .single();
    res.json({ profile: data });
  } catch (err) {
    next(err);
  }
});

export default router;
