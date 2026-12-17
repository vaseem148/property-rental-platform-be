import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { AppConfig } from './config/app-config.service';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app);

  const port = app.get(AppConfig).get('PORT');
  await app.listen(port);
  Logger.log(`API ready on http://localhost:${port}/api (docs at /api/docs)`, 'Bootstrap');
}

void bootstrap();
