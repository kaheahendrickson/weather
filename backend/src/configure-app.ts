import { INestApplication, ValidationPipe } from '@nestjs/common';

/** Settings the running app and the tests share. */
export function configureApp<T extends INestApplication>(app: T): T {
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  return app;
}
