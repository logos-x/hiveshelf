import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { requestIdMiddleware } from '../logging/request-id.middleware.ts';
import { bodyParserErrorMiddleware } from './body-parser-error.middleware.ts';

export function configureHttpSecurity(
  app: NestExpressApplication,
  origins: string[],
): void {
  app.set('trust proxy', false);

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(requestIdMiddleware);

  app.enableCors({
    origin: origins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  app.useBodyParser('json', {
    limit: '100kb',
    strict: true,
  });

  app.useBodyParser('urlencoded', {
    limit: '100kb',
    extended: false,
    parameterLimit: 100,
  });

  app.use(bodyParserErrorMiddleware);
}
