import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { createTestApp } from './helpers.js';

describe('Health (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health is public and reports the database as up', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      status: 'ok',
      database: { status: 'up' },
    });
    expect(typeof res.body.data.version).toBe('string');
  });

  it('has the organisation settings row created by the first migration', async () => {
    const settings = await app
      .get(PrismaService)
      .organizationSettings.findUniqueOrThrow({ where: { id: 1 } });
    expect(settings.maxActiveUsers).toBe(10);
    expect(settings.defaultTimezone).toBe('Asia/Kolkata');
  });

  it('returns errors in the standard format', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/does-not-exist')
      .expect(404);

    expect(res.body).toMatchObject({
      success: false,
      error: { statusCode: 404, code: 'NOT_FOUND' },
      path: '/api/v1/does-not-exist',
    });
  });

  it('sends secure HTTP headers', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
