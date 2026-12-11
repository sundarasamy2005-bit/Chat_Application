import { z } from 'zod';

export const usernameQuerySchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,24}$/, 'Username must be 3-24 lowercase alphanumeric or underscore characters'),
});

export const updateProfileSchema = z.object({
  full_name: z.string().trim().min(1).max(100).optional(),
  bio: z.string().trim().max(300).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,24}$/)
    .optional(),
});

export const createConversationSchema = z.object({
  conversation_type: z.enum(['direct', 'group']),
  name: z.string().trim().min(1).max(80).optional(),
  memberIds: z.array(z.string().uuid()).min(1).max(100),
});

export const updateConversationSchema = z.object({
  name: z.string().trim().min(1).max(80),
});

export const addMemberSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(['admin', 'member']).default('member'),
});

export const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(4000),
  message_type: z.enum(['text', 'image', 'file', 'system']).default('text'),
  reply_to_id: z.string().uuid().nullable().optional(),
  forwarded_from_id: z.string().uuid().nullable().optional(),
  client_message_id: z.string().max(120).optional(),
});

export const editMessageSchema = z.object({
  content: z.string().trim().min(1).max(4000),
});

export const reactionSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});

export const reportUserSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});
