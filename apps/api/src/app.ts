import Fastify, { type FastifyInstance } from 'fastify';
import { type AppEnv } from './env.js';

export interface BuildAppOptions {
  env: AppEnv;
  logger?: boolean;
}

export function buildApp({
  env,
  logger = env.NODE_ENV !== 'test',
}: BuildAppOptions): FastifyInstance {
  const app = Fastify({
    logger: logger
      ? {
          level: env.NODE_ENV === 'production' ? 'info' : 'debug',
        }
      : false,
    trustProxy: true,
    bodyLimit: 1024 * 1024, // 1 MiB
  });

  app.get('/api/health', async () => {
    return {
      status: 'ok',
      version: '0.1.0',
      stage: 'stage-1',
      time: new Date().toISOString(),
    };
  });

  app.setNotFoundHandler(async (_request, reply) => {
    return reply.code(404).send({
      error: 'Not Found',
    });
  });

  app.setErrorHandler(async (error, _request, reply) => {
    app.log.error(error);
    const statusCode =
      typeof error === 'object' &&
      error !== null &&
      'statusCode' in error &&
      typeof error.statusCode === 'number' &&
      error.statusCode >= 400 &&
      error.statusCode < 600
        ? error.statusCode
        : 500;

    const message = error instanceof Error ? error.message : 'Request Error';

    return reply.code(statusCode).send({
      error: statusCode === 500 ? 'Internal Server Error' : message,
    });
  });

  return app;
}
