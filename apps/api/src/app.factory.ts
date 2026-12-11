import 'reflect-metadata';
import './common/session.types';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { APP_CONFIG, loadConfig, type AppConfig } from './config/config';
import { configureHttp } from './http-security';

/** The configured app, not yet listening: main.ts listens on a port, Vercel wraps it in a function. */
export async function createApp(): Promise<NestExpressApplication> {
  // Fail fast on invalid configuration before anything else starts.
  loadConfig();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    bodyParser: false,
  });
  app.useLogger(app.get(Logger));
  configureHttp(app, app.get<AppConfig>(APP_CONFIG));
  return app;
}
