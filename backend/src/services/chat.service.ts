import { supabaseAdmin } from '../config/supabase.js';
import { AppError } from '../middleware/errorHandler.js';
import { sanitizeText } from '../utils/sanitize.js';

export async function assertConversationMember(conversationId: string, userId: string) {
  const { data, error } = await supabaseAdmin
    .from('conversation_members')
    .select('id, role')
    .eq('conversation_id', conversationId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !data) {
    throw new AppError(403, 'You are not a member of this conversation');
  }
  return data;
}

export async function assertConversationAdmin(conversationId: string, userId: string) {
  const member = await assertConversationMember(conversationId, userId);
  if (member.role !== 'admin') {
    throw new AppError(403, 'Group administrator permissions required');
  }
  return member;
}

export async function listUserConversations(userId: string) {
  const { data: memberships, error: memErr } = await supabaseAdmin
    .from('conversation_members')
    .select('conversation_id')
    .eq('user_id', userId);

  if (memErr) throw new AppError(500, memErr.message);
  const convIds = (memberships || []).map((m) => m.conversation_id);
  if (convIds.length === 0) return [];

  const { data: convs, error: convErr } = await supabaseAdmin
    .from('conversations')
    .select(
      `
      *,
      members:conversation_members(
        id, conversation_id, user_id, role, joined_at,
        profile:profiles(id, username, full_name, avatar_url, bio)
      )
    `
    )
    .in('id', convIds)
    .order('created_at', { ascending: false });

  if (convErr) throw new AppError(500, convErr.message);

  // Attach last message for each conversation
  const enriched = await Promise.all(
    (convs || []).map(async (conv) => {
      const { data: lastMsg } = await supabaseAdmin
        .from('messages')
        .select('*')
        .eq('conversation_id', conv.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      return {
        ...conv,
        last_message: lastMsg || null,
        unread_count: 0,
      };
    })
  );

  return enriched;
}

export async function createOrGetConversation(params: {
  creatorId: string;
  conversationType: 'direct' | 'group';
  name?: string;
  memberIds: string[];
}) {
  const uniqueMembers = Array.from(new Set([params.creatorId, ...params.memberIds]));

  if (params.conversationType === 'direct') {
    if (uniqueMembers.length !== 2) {
      throw new AppError(400, 'Direct conversation must have exactly 2 participants');
    }
    const otherId = uniqueMembers.find((id) => id !== params.creatorId)!;

    // Check if either user blocked the other
    const { data: block } = await supabaseAdmin
      .from('blocked_users')
      .select('id')
      .or(
        `and(blocker_id.eq.${params.creatorId},blocked_id.eq.${otherId}),and(blocker_id.eq.${otherId},blocked_id.eq.${params.creatorId})`
      )
      .maybeSingle();
    if (block) {
      throw new AppError(403, 'Cannot start a conversation with a blocked user');
    }

    // Reuse existing direct conversation if one exists
    const { data: myConvs } = await supabaseAdmin
      .from('conversation_members')
      .select('conversation_id')
      .eq('user_id', params.creatorId);

    const myConvIds = (myConvs || []).map((c) => c.conversation_id);
    if (myConvIds.length > 0) {
      const { data: existingDirect } = await supabaseAdmin
        .from('conversation_members')
        .select('conversation_id, conversations!inner(id, conversation_type)')
        .eq('user_id', otherId)
        .in('conversation_id', myConvIds)
        .eq('conversations.conversation_type', 'direct')
        .limit(1)
        .maybeSingle();

      if (existingDirect) {
        const { data: conv } = await supabaseAdmin
          .from('conversations')
          .select('*')
          .eq('id', existingDirect.conversation_id)
          .single();
        return conv;
      }
    }
  }

  const { data: created, error: createErr } = await supabaseAdmin
    .from('conversations')
    .insert({
      conversation_type: params.conversationType,
      name: params.conversationType === 'group' ? sanitizeText(params.name || 'New Group') : null,
      created_by: params.creatorId,
    })
    .select('*')
    .single();

  if (createErr || !created) {
    throw new AppError(500, createErr?.message || 'Failed to create conversation');
  }

  const memberRows = uniqueMembers.map((uid) => ({
    conversation_id: created.id,
    user_id: uid,
    role: uid === params.creatorId ? 'admin' : 'member',
  }));

  const { error: memErr } = await supabaseAdmin.from('conversation_members').insert(memberRows);
  if (memErr) throw new AppError(500, memErr.message);

  return created;
}

export async function createMessageRecord(params: {
  conversationId: string;
  senderId: string;
  content: string;
  messageType?: 'text' | 'image' | 'file' | 'system';
  replyToId?: string | null;
  forwardedFromId?: string | null;
  clientMessageId?: string;
}) {
  await assertConversationMember(params.conversationId, params.senderId);

  const sanitizedContent = sanitizeText(params.content);

  // Idempotent duplicate check if clientMessageId is provided
  if (params.clientMessageId) {
    const { data: existing } = await supabaseAdmin
      .from('messages')
      .select(
        `*, sender:profiles(id, username, full_name, avatar_url), attachments(*), reactions:message_reactions(*), receipts:message_receipts(*)`
      )
      .eq('conversation_id', params.conversationId)
      .eq('sender_id', params.senderId)
      .eq('client_message_id', params.clientMessageId)
      .maybeSingle();

    if (existing) return existing;
  }

  const { data: inserted, error } = await supabaseAdmin
    .from('messages')
    .insert({
      conversation_id: params.conversationId,
      sender_id: params.senderId,
      content: sanitizedContent,
      message_type: params.messageType || 'text',
      reply_to_id: params.replyToId || null,
      forwarded_from_id: params.forwardedFromId || null,
      client_message_id: params.clientMessageId || null,
    })
    .select(
      `*, sender:profiles(id, username, full_name, avatar_url), attachments(*), reactions:message_reactions(*), receipts:message_receipts(*)`
    )
    .single();

  if (error || !inserted) {
    throw new AppError(500, error?.message || 'Failed to persist message');
  }

  return inserted;
}
