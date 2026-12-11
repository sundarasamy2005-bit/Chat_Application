import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getRedisClients } from '../config/redis.js';
import { supabaseAdmin, verifyFirebaseToken } from '../config/supabase.js';
import { assertConversationMember, createMessageRecord } from '../services/chat.service.js';

interface AuthedSocket extends Socket {
  data: {
    userId: string;
    username: string;
  };
}

const localOnlineUsers = new Map<string, number>();

export function setupSocketIO(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: env.corsOriginList,
      credentials: true,
    },
    pingInterval: 25000,
    pingTimeout: 20000,
    maxHttpBufferSize: 1e6,
  });

  const redis = getRedisClients();
  if (redis) {
    io.adapter(createAdapter(redis.pubClient, redis.subClient));
    logger.info('Socket.IO Redis adapter attached');
  }

  // Authenticate every WebSocket handshake with Supabase JWT
  io.use(async (socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ||
        socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');

      if (!token) {
        return next(new Error('Unauthorized: missing access token'));
      }

      const user = await verifyFirebaseToken(token);
      if (!user) {
        return next(new Error('Unauthorized: invalid Firebase access token'));
      }

      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('username')
        .eq('id', user.id)
        .maybeSingle();

      (socket as AuthedSocket).data = {
        userId: user.id,
        username: profile?.username || user.email || 'user',
      };
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', async (rawSocket) => {
    const socket = rawSocket as AuthedSocket;
    const { userId, username } = socket.data;

    // Join personal user room for direct notifications
    socket.join(`user:${userId}`);

    // Track presence
    const count = (localOnlineUsers.get(userId) || 0) + 1;
    localOnlineUsers.set(userId, count);
    if (redis) {
      await redis.presenceClient.sadd('chatsphere:online_users', userId);
      const allOnline = await redis.presenceClient.smembers('chatsphere:online_users');
      socket.emit('presence:list', allOnline);
    } else {
      socket.emit('presence:list', Array.from(localOnlineUsers.keys()));
    }
    if (count === 1) {
      io.emit('presence:online', { userId });
    }

    socket.on('conversation:join', async ({ conversationId }: { conversationId: string }) => {
      try {
        await assertConversationMember(conversationId, userId);
        socket.join(`conv:${conversationId}`);
        socket.to(`conv:${conversationId}`).emit('conversation:user_joined', {
          conversationId,
          userId,
          username,
        });
      } catch (err) {
        socket.emit('error:message', { message: (err as Error).message });
      }
    });

    socket.on('conversation:leave', ({ conversationId }: { conversationId: string }) => {
      socket.leave(`conv:${conversationId}`);
      socket.to(`conv:${conversationId}`).emit('conversation:user_left', {
        conversationId,
        userId,
        username,
      });
    });

    socket.on(
      'message:send',
      async (
        payload: {
          conversationId: string;
          content: string;
          replyToId?: string | null;
          clientMessageId?: string;
        },
        ack?: (res: { ok: boolean; message?: unknown; error?: string }) => void
      ) => {
        try {
          if (!payload?.conversationId || !payload?.content?.trim()) {
            ack?.({ ok: false, error: 'Invalid message payload' });
            return;
          }

          const message = await createMessageRecord({
            conversationId: payload.conversationId,
            senderId: userId,
            content: payload.content,
            replyToId: payload.replyToId,
            clientMessageId: payload.clientMessageId,
          });

          io.to(`conv:${payload.conversationId}`).emit('message:new', message);
          ack?.({ ok: true, message });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Message delivery failed';
          ack?.({ ok: false, error: msg });
          socket.emit('error:message', { message: msg });
        }
      }
    );

    socket.on('typing:start', ({ conversationId }: { conversationId: string }) => {
      socket.to(`conv:${conversationId}`).emit('typing:start', {
        conversationId,
        userId,
        username,
      });
    });

    socket.on('typing:stop', ({ conversationId }: { conversationId: string }) => {
      socket.to(`conv:${conversationId}`).emit('typing:stop', {
        conversationId,
        userId,
        username,
      });
    });

    socket.on(
      'receipt:read',
      async ({ messageId, conversationId }: { messageId: string; conversationId: string }) => {
        try {
          const now = new Date().toISOString();
          await supabaseAdmin.from('message_receipts').upsert(
            {
              message_id: messageId,
              user_id: userId,
              delivered_at: now,
              read_at: now,
            },
            { onConflict: 'message_id,user_id' }
          );
          io.to(`conv:${conversationId}`).emit('receipt:updated', {
            messageId,
            userId,
            read_at: now,
          });
        } catch {
          // Non-fatal
        }
      }
    );

    socket.on('disconnect', async () => {
      const next = (localOnlineUsers.get(userId) || 1) - 1;
      if (next <= 0) {
        localOnlineUsers.delete(userId);
        if (redis) {
          await redis.presenceClient.srem('chatsphere:online_users', userId);
        }
        io.emit('presence:offline', { userId });
      } else {
        localOnlineUsers.set(userId, next);
      }
    });
  });

  return io;
}
