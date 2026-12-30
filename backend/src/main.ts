import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';

// Before the app is created, so that everything in it is measured.
if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) await import('./telemetry.js');

const app = configureApp(await NestFactory.create(AppModule));
app.enableShutdownHooks();

// The interactive docs are for development. Behind a proxy the app is public.
if (!process.env.ORIGIN_SECRET && process.env.NODE_ENV !== 'production') {
  const config = new DocumentBuilder().setTitle('Weather').build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config));
}

// Without the secret, anyone could call the backend directly, so it only listens on this machine.
const host = process.env.ORIGIN_SECRET ? '0.0.0.0' : '127.0.0.1';
await app.listen(process.env.PORT ?? 8000, host);
