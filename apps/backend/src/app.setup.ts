import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { API_PREFIX } from '@inteflow/shared';
import cookieParser from 'cookie-parser';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor.js';
import type { Env } from './config/env.validation.js';
import { AppIoAdapter } from './realtime/app-io.adapter.js';

/**
 * Global HTTP setup, shared by main.ts and the e2e tests so that
 * tests run against exactly the same configuration as the real app.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  // Read the real client IP from X-Forwarded-For set by trusted proxies
  // (the Next.js server locally; the load balancer in production).
  (app as NestExpressApplication).set(
    'trust proxy',
    config.get('TRUST_PROXY', { infer: true }),
  );
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: config.get('CORS_ORIGINS', { infer: true }),
    credentials: true,
  });
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
  app.useWebSocketAdapter(
    new AppIoAdapter(app, config.get('CORS_ORIGINS', { infer: true })),
  );
  app.enableShutdownHooks();
}

/** Swagger UI at /api/docs, raw spec at /api/docs-json. */
export function setupSwagger(app: INestApplication): void {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('InteFlow API')
      .setDescription(
        'InteFlow by Intenext Solutions. All routes are under /api/v1.',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .build(),
  );
  SwaggerModule.setup('api/docs', app, document);
}
