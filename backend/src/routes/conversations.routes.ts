import { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  addMemberSchema,
  createConversationSchema,
  updateConversationSchema,
} from '../validators/schemas.js';
import {
  assertConversationAdmin,
  assertConversationMember,
  createOrGetConversation,
  listUserConversations,
} from '../services/chat.service.js';
import { supabaseAdmin } from '../config/supabase.js';
import { sanitizeText } from '../utils/sanitize.js';
import { recordAuditLog } from '../utils/audit.js';
import { AppError } from '../middleware/errorHandler.js';

const router = Router();

router.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const conversations = await listUserConversations(req.user!.id);
    res.json({ conversations });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = createConversationSchema.parse(req.body);
    const conversation = await createOrGetConversation({
      creatorId: req.user!.id,
      conversationType: body.conversation_type,
      name: body.name,
      memberIds: body.memberIds,
    });
    res.status(201).json({ conversation });
  } catch (err) {
    next(err);
  }
});

router.patch('/:conversationId', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const conversationId = String(req.params.conversationId);
    const { name } = updateConversationSchema.parse(req.body);
    await assertConversationAdmin(conversationId, req.user!.id);

    const { data, error } = await supabaseAdmin
      .from('conversations')
      .update({ name: sanitizeText(name) })
      .eq('id', conversationId)
      .select('*')
      .single();

    if (error) throw new AppError(400, error.message);
    res.json({ conversation: data });
  } catch (err) {
    next(err);
  }
});

router.post('/:conversationId/members', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const conversationId = String(req.params.conversationId);
    const { userId, role } = addMemberSchema.parse(req.body);
    await assertConversationAdmin(conversationId, req.user!.id);

    const { data, error } = await supabaseAdmin
      .from('conversation_members')
      .upsert(
        { conversation_id: conversationId, user_id: userId, role },
        { onConflict: 'conversation_id,user_id' }
      )
      .select('*')
      .single();

    if (error) throw new AppError(400, error.message);
    await recordAuditLog({
      actorId: req.user!.id,
      action: 'group.member_added',
      targetType: 'conversation',
      targetId: conversationId,
      metadata: { addedUserId: userId },
    });
    res.status(201).json({ member: data });
  } catch (err) {
    next(err);
  }
});

router.delete(
  '/:conversationId/members/:userId',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const conversationId = String(req.params.conversationId);
      const targetUserId = String(req.params.userId);
      await assertConversationAdmin(conversationId, req.user!.id);

      const { error } = await supabaseAdmin
        .from('conversation_members')
        .delete()
        .eq('conversation_id', conversationId)
        .eq('user_id', targetUserId);

      if (error) throw new AppError(400, error.message);
      await recordAuditLog({
        actorId: req.user!.id,
        action: 'group.member_removed',
        targetType: 'conversation',
        targetId: conversationId,
        metadata: { removedUserId: targetUserId },
      });
      res.json({ removed: true });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/:conversationId/leave', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const conversationId = String(req.params.conversationId);
    await assertConversationMember(conversationId, req.user!.id);

    const { error } = await supabaseAdmin
      .from('conversation_members')
      .delete()
      .eq('conversation_id', conversationId)
      .eq('user_id', req.user!.id);

    if (error) throw new AppError(400, error.message);
    res.json({ left: true });
  } catch (err) {
    next(err);
  }
});

export default router;
