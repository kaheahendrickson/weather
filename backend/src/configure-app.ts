import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Request, Response } from 'express';
import { trustedProxy } from './access/trusted-proxy.js';

/** Settings the running app and the tests share. */
export function configureApp<T extends INestApplication>(app: T): T {
  // Before the proxy check, because the host's health check doesn't come through the proxy.
  app.use('/health', (_request: Request, response: Response) => {
    response.json({ status: 'ok' });
  });
  app.use(trustedProxy());
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  return app;
}
