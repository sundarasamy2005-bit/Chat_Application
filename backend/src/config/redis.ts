import { Redis } from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

export interface RedisClients {
  pubClient: Redis;
  subClient: Redis;
  presenceClient: Redis;
}

let clients: RedisClients | null = null;

export async function initRedis(): Promise<RedisClients | null> {
  if (!env.REDIS_URL) {
    logger.info('REDIS_URL not set; running Socket.IO in single-instance mode');
    return null;
  }

  try {
    const pubClient = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      retryStrategy: (times: number) => (times > 3 ? null : Math.min(times * 200, 1000)),
    });
    const subClient = pubClient.duplicate();
    const presenceClient = pubClient.duplicate();

    await Promise.all([pubClient.connect(), subClient.connect(), presenceClient.connect()]);
    clients = { pubClient, subClient, presenceClient };
    logger.info('Redis connected for Socket.IO adapter and presence cache');
    return clients;
  } catch (err) {
    logger.warn({ err }, 'Redis unavailable; falling back to single-instance in-memory mode');
    return null;
  }
}

export function getRedisClients(): RedisClients | null {
  return clients;
}

export async function closeRedis(): Promise<void> {
  if (!clients) return;
  await Promise.allSettled([
    clients.pubClient.quit(),
    clients.subClient.quit(),
    clients.presenceClient.quit(),
  ]);
  clients = null;
}
