import 'reflect-metadata';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { BrainHandler } from './modules/calls/brain.handler.js';
import { ChatHandler } from './modules/conversation/chat.handler.js';
import type { Composition } from './platform/adapters.js';
import type { Clock } from './platform/clock.js';
import type { AppConfig } from './platform/config.js';
import { SocketServer } from './platform/socket-server.js';

/** Builds the app (shared by main.ts and the e2e tests). */
export async function createApp(
  config: AppConfig,
  composition: Composition,
  clock?: Clock,
): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.create(config, composition, clock), {
    logger: config.NODE_ENV === 'test' ? ['error'] : ['log', 'warn', 'error'],
  });
  app.enableCors({
    origin: config.CORS_ORIGINS.split(',').map((s) => s.trim()),
    credentials: true,
  });
  app.enableShutdownHooks();
  const sockets = app.get(SocketServer);
  const chat = app.get(ChatHandler);
  const brain = app.get(BrainHandler);
  sockets.route('/ws', (socket, token) => chat.handle(socket, token));
  sockets.route('/brain', (socket, token) => brain.handle(socket, token));
  sockets.attach(app.getHttpServer() as Server);
  return app;
}
