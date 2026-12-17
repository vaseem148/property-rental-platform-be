import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { ValidationError } from 'class-validator';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { resolve } from 'node:path';
import { SocketIoAdapter } from './adapters/socket-io.adapter';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { AppConfig } from './config/app-config.service';
import { REFRESH_COOKIE } from './modules/auth/auth.constants';

/** Shared by main.ts and the e2e tests so both run the exact same HTTP pipeline. */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(AppConfig);

  app.setGlobalPrefix('api');
  if (config.get('TRUST_PROXY')) app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cookieParser());
  app.enableCors({ origin: config.get('WEB_ORIGIN'), credentials: true });
  app.useWebSocketAdapter(new SocketIoAdapter(app, config.get('WEB_ORIGIN')));
  app.useStaticAssets(resolve(config.get('UPLOADS_DIR')), { prefix: '/uploads/', maxAge: '7d' });
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) =>
        new BadRequestException({ message: 'Validation failed', details: flatten(errors) }),
    }),
  );
  app.enableShutdownHooks();

  if (config.get('SWAGGER_ENABLED')) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Sakan API')
        .setDescription(
          'Dubai property rentals: listings, AI natural-language search, viewings, chat and dashboards. ' +
            'Log in with POST /api/auth/login (e.g. tenant@sakan.demo / Demo@123) and paste the accessToken into Authorize.',
        )
        .setVersion('1.0')
        .addBearerAuth()
        .addCookieAuth(REFRESH_COOKIE)
        .build(),
    );
    SwaggerModule.setup('api/docs', app, document, { customSiteTitle: 'Sakan API docs' });
  }
}

const flatten = (errors: ValidationError[], parent = ''): string[] =>
  errors.flatMap((error) => {
    const path = parent ? `${parent}.${error.property}` : error.property;
    const own = Object.values(error.constraints ?? {}).map((message) =>
      parent ? message.replace(error.property, path) : message,
    );
    return [...own, ...flatten(error.children ?? [], path)];
  });
