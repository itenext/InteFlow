import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/database/prisma.service.js';

// Runs against the real PostgreSQL from DATABASE_URL (.env or CI service).
describe('Health (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health reports the API and database as up', async () => {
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

  it('reads organisation settings created by the first migration', async () => {
    const prisma = app.get(PrismaService);
    const settings = await prisma.organizationSettings.upsert({
      where: { id: 1 },
      update: {},
      create: { id: 1 },
    });
    expect(settings.maxActiveUsers).toBe(10);
  });

  it('returns errors in the standard format for unknown routes', async () => {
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
