import { Router } from 'express';
import { env } from '../config/env.js';
import { getRedisClients } from '../config/redis.js';

const router = Router();

router.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'chatsphere-backend',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

router.get('/ready', async (_req, res) => {
  const redis = getRedisClients();
  let redisStatus = 'disabled';
  if (redis) {
    try {
      await redis.presenceClient.ping();
      redisStatus = 'connected';
    } catch {
      redisStatus = 'disconnected';
    }
  }

  res.json({
    status: 'ready',
    supabaseConfigured: env.isSupabaseConfigured,
    redis: redisStatus,
    memoryMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
  });
});

export default router;
