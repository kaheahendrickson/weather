import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';

const app = configureApp(await NestFactory.create(AppModule));
app.enableShutdownHooks();

const config = new DocumentBuilder().setTitle('Weather').build();
SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config));

// Single-user app with no login, so it only listens on this machine.
await app.listen(process.env.PORT ?? 8000, '127.0.0.1');
