import { INestApplication, ValidationPipe } from '@nestjs/common';
import { trustedProxy } from './access/trusted-proxy.js';

/** Settings the running app and the tests share. */
export function configureApp<T extends INestApplication>(app: T): T {
  app.use(trustedProxy());
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  return app;
}
