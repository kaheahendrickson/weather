import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';

const app = configureApp(await NestFactory.create(AppModule));
app.enableShutdownHooks();

// The interactive docs are for development. Behind a proxy the app is public.
if (!process.env.ORIGIN_SECRET && process.env.NODE_ENV !== 'production') {
  const config = new DocumentBuilder().setTitle('Weather').build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config));
}

// Only listens on this machine. See "Before it goes public" in the README.
await app.listen(process.env.PORT ?? 8000, '127.0.0.1');
