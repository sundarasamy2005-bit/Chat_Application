import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { closeRedis, initRedis } from './config/redis.js';
import { setupSocketIO } from './sockets/index.js';

async function bootstrap() {
  await initRedis();
  const app = createApp();
  const server = http.createServer(app);
  const io = setupSocketIO(server);

  server.listen(env.PORT, () => {
    logger.info(`ChatSphere backend listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    io.close();
    await closeRedis();
    server.close(() => {
      logger.info('HTTP server closed');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  logger.fatal({ err }, 'Failed to start ChatSphere backend');
  process.exit(1);
});
