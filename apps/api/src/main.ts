import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import dotenv from 'dotenv';
import { AppModule } from './app.module';
import { configureApplication } from './configure-application';
import { parseApiEnvironment } from './config/environment';
import { StructuredLogger } from './common/structured-logger';
import { PrismaService } from './database/prisma.service';

for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
  if (existsSync(candidate)) {
    dotenv.config({ path: candidate });
    break;
  }
}

async function bootstrap(): Promise<void> {
  const environment = parseApiEnvironment(process.env);
  const app = await NestFactory.create(AppModule, {
    logger: new StructuredLogger(),
  });
  configureApplication(app, environment, app.get(PrismaService));
  app.enableShutdownHooks();
  await app.listen(environment.API_PORT, '0.0.0.0');
}

void bootstrap();
