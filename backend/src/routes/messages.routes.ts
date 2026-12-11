import { Router } from 'express';
import multer from 'multer';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { assertConversationMember, createMessageRecord } from '../services/chat.service.js';
import { editMessageSchema, reactionSchema, sendMessageSchema } from '../validators/schemas.js';
import { supabaseAdmin } from '../config/supabase.js';
import { env } from '../config/env.js';
import { sanitizeText, validateUploadedFile } from '../utils/sanitize.js';
import { AppError } from '../middleware/errorHandler.js';

const router = Router();
const maxBytes = env.MAX_UPLOAD_SIZE_MB * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxBytes } });

router.get('/conversation/:conversationId', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const conversationId = String(req.params.conversationId);
    await assertConversationMember(conversationId, req.user!.id);

    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const before = req.query.before ? String(req.query.before) : null;

    let query = supabaseAdmin
      .from('messages')
      .select(
        `
        *,
        sender:profiles(id, username, full_name, avatar_url),
        attachments(*),
        reactions:message_reactions(*),
        receipts:message_receipts(*)
      `
      )
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (before) {
      query = query.lt('created_at', before);
    }

    const { data, error } = await query;
    if (error) throw new AppError(500, error.message);

    // Filter out messages hidden for self
    const { data: hiddenRows } = await supabaseAdmin
      .from('message_hidden_for')
      .select('message_id')
      .eq('user_id', req.user!.id);
    const hiddenSet = new Set((hiddenRows || []).map((h) => h.message_id));

    const visible = (data || []).filter((m) => !hiddenSet.has(m.id)).reverse();
    res.json({ messages: visible });
  } catch (err) {
    next(err);
  }
});

router.get(
  '/conversation/:conversationId/search',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const conversationId = String(req.params.conversationId);
      await assertConversationMember(conversationId, req.user!.id);
      const q = String(req.query.q || '').trim();
      if (!q) {
        res.json({ messages: [] });
        return;
      }

      const { data, error } = await supabaseAdmin
        .from('messages')
        .select('*, sender:profiles(id, username, full_name, avatar_url)')
        .eq('conversation_id', conversationId)
        .is('deleted_at', null)
        .ilike('content', `%${q}%`)
        .order('created_at', { ascending: false })
        .limit(30);

      if (error) throw new AppError(500, error.message);
      res.json({ messages: (data || []).reverse() });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/conversation/:conversationId', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const conversationId = String(req.params.conversationId);
    const body = sendMessageSchema.parse(req.body);
    const message = await createMessageRecord({
      conversationId,
      senderId: req.user!.id,
      content: body.content,
      messageType: body.message_type,
      replyToId: body.reply_to_id,
      forwardedFromId: body.forwarded_from_id,
      clientMessageId: body.client_message_id,
    });
    res.status(201).json({ message });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/conversation/:conversationId/attachment',
  requireAuth,
  upload.single('file'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const conversationId = String(req.params.conversationId);
      await assertConversationMember(conversationId, req.user!.id);

      if (!req.file) throw new AppError(400, 'No file uploaded');
      const check = validateUploadedFile(req.file, maxBytes);
      if (!check.valid) throw new AppError(400, check.reason || 'Invalid file');

      const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `${conversationId}/${req.user!.id}/${Date.now()}-${safeName}`;

      const { error: uploadErr } = await supabaseAdmin.storage
        .from('chat-attachments')
        .upload(storagePath, req.file.buffer, { contentType: req.file.mimetype });

      if (uploadErr) throw new AppError(500, uploadErr.message);

      const { data: signed } = await supabaseAdmin.storage
        .from('chat-attachments')
        .createSignedUrl(storagePath, 60 * 60 * 24);

      const isImage = req.file.mimetype.startsWith('image/');
      const message = await createMessageRecord({
        conversationId,
        senderId: req.user!.id,
        content: String(req.body.content || req.file.originalname),
        messageType: isImage ? 'image' : 'file',
        replyToId: req.body.reply_to_id || null,
        clientMessageId: req.body.client_message_id || undefined,
      });

      const { data: attachment, error: attErr } = await supabaseAdmin
        .from('attachments')
        .insert({
          message_id: message.id,
          storage_path: storagePath,
          file_name: req.file.originalname,
          file_type: req.file.mimetype,
          file_size: req.file.size,
        })
        .select('*')
        .single();

      if (attErr) throw new AppError(500, attErr.message);

      res.status(201).json({
        message: {
          ...message,
          attachments: [{ ...attachment, public_url: signed?.signedUrl }],
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch('/:messageId', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const messageId = String(req.params.messageId);
    const { content } = editMessageSchema.parse(req.body);

    const { data: existing } = await supabaseAdmin
      .from('messages')
      .select('id, sender_id')
      .eq('id', messageId)
      .single();

    if (!existing) throw new AppError(404, 'Message not found');
    if (existing.sender_id !== req.user!.id) {
      throw new AppError(403, 'You can only edit your own messages');
    }

    const { data, error } = await supabaseAdmin
      .from('messages')
      .update({ content: sanitizeText(content) })
      .eq('id', messageId)
      .select('*')
      .single();

    if (error) throw new AppError(400, error.message);
    res.json({ message: data });
  } catch (err) {
    next(err);
  }
});

router.delete('/:messageId', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const messageId = String(req.params.messageId);
    const scope = req.query.scope === 'self' ? 'self' : 'everyone';

    const { data: existing } = await supabaseAdmin
      .from('messages')
      .select('id, sender_id, conversation_id')
      .eq('id', messageId)
      .single();

    if (!existing) throw new AppError(404, 'Message not found');
    await assertConversationMember(existing.conversation_id, req.user!.id);

    if (scope === 'self') {
      await supabaseAdmin
        .from('message_hidden_for')
        .upsert({ message_id: messageId, user_id: req.user!.id }, { onConflict: 'message_id,user_id' });
      res.json({ deleted: true, scope: 'self' });
      return;
    }

    if (existing.sender_id !== req.user!.id) {
      throw new AppError(403, 'Only the sender can delete a message for everyone');
    }

    const { error } = await supabaseAdmin
      .from('messages')
      .update({ deleted_at: new Date().toISOString(), content: '' })
      .eq('id', messageId);

    if (error) throw new AppError(400, error.message);
    res.json({ deleted: true, scope: 'everyone' });
  } catch (err) {
    next(err);
  }
});

router.post('/:messageId/reactions', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const messageId = String(req.params.messageId);
    const { emoji } = reactionSchema.parse(req.body);

    const { data: msg } = await supabaseAdmin
      .from('messages')
      .select('conversation_id')
      .eq('id', messageId)
      .single();
    if (!msg) throw new AppError(404, 'Message not found');
    await assertConversationMember(msg.conversation_id, req.user!.id);

    const { data: existing } = await supabaseAdmin
      .from('message_reactions')
      .select('id')
      .eq('message_id', messageId)
      .eq('user_id', req.user!.id)
      .eq('emoji', emoji)
      .maybeSingle();

    if (existing) {
      await supabaseAdmin.from('message_reactions').delete().eq('id', existing.id);
      res.json({ toggled: 'removed' });
      return;
    }

    await supabaseAdmin.from('message_reactions').insert({
      message_id: messageId,
      user_id: req.user!.id,
      emoji,
    });
    res.status(201).json({ toggled: 'added' });
  } catch (err) {
    next(err);
  }
});

router.post('/conversation/:conversationId/read', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const conversationId = String(req.params.conversationId);
    await assertConversationMember(conversationId, req.user!.id);

    const { data: msgs } = await supabaseAdmin
      .from('messages')
      .select('id')
      .eq('conversation_id', conversationId)
      .neq('sender_id', req.user!.id)
      .order('created_at', { ascending: false })
      .limit(50);

    if (msgs && msgs.length > 0) {
      const now = new Date().toISOString();
      const rows = msgs.map((m) => ({
        message_id: m.id,
        user_id: req.user!.id,
        delivered_at: now,
        read_at: now,
      }));
      await supabaseAdmin
        .from('message_receipts')
        .upsert(rows, { onConflict: 'message_id,user_id' });
    }

    res.json({ markedRead: msgs?.length || 0 });
  } catch (err) {
    next(err);
  }
});

export default router;
