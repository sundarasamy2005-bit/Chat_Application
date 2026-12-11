import http from 'node:http';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { setupSocketIO } from '../src/sockets/index.js';
import { sanitizeText, validateUploadedFile } from '../src/utils/sanitize.js';

describe('ChatSphere Backend API & Security', () => {
  const app = createApp();

  it('GET /health returns 200 ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('chatsphere-backend');
  });

  it('GET /health/ready returns readiness state', async () => {
    const res = await request(app).get('/health/ready');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
  });

  it('rejects unauthenticated requests to protected routes with 401', async () => {
    const res = await request(app).get('/api/conversations');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/Missing or invalid Authorization/i);
  });

  it('validates username query format on /api/auth/check-username', async () => {
    const res = await request(app)
      .get('/api/auth/check-username')
      .query({ username: 'INVALID USERNAME!' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Validation error');
  });

  it('sanitizes XSS payloads and blocks executable uploads', () => {
    expect(sanitizeText('<script>alert(1)</script>')).toBe(
      '&lt;script&gt;alert(1)&lt;/script&gt;'
    );

    const exeCheck = validateUploadedFile(
      { originalname: 'malware.exe', mimetype: 'application/x-msdownload', size: 1024 },
      10 * 1024 * 1024
    );
    expect(exeCheck.valid).toBe(false);

    const pngCheck = validateUploadedFile(
      { originalname: 'photo.png', mimetype: 'image/png', size: 2048 },
      10 * 1024 * 1024
    );
    expect(pngCheck.valid).toBe(true);
  });

  it('rejects Socket.IO connections without a valid JWT', async () => {
    const server = http.createServer(app);
    setupSocketIO(server);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address() as { port: number };

    await new Promise<void>((resolve) => {
      const client = ioClient(`http://127.0.0.1:${addr.port}`, {
        transports: ['websocket'],
        reconnection: false,
      });
      client.on('connect_error', (err) => {
        expect(err.message).toMatch(/Unauthorized/i);
        client.close();
        server.close();
        resolve();
      });
    });
  });
});
