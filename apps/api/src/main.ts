import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { Logger } from 'nestjs-pino';
import { Env } from './config/env.schema.js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { configureHttpSecurity } from './common/configure-http-security.ts';
import type { Request, Response, NextFunction } from 'express';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    bodyParser: false,
  });

  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  const origins = config
    .get('WEB_ORIGIN', { infer: true })
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  configureHttpSecurity(app, origins);

  if (config.get('PROXY_IP_DIAGNOSTICS', { infer: true })) {
    const logger = app.get(Logger);

    app.use((req: Request, res: Response, next: NextFunction) => {
      const requestId = String(req.id ?? '');

      const isProbe =
        req.method === 'GET' &&
        req.path === '/ping' &&
        /^proxy-probe-[a-z0-9-]{1,64}$/.test(requestId);

      if (isProbe) {
        res.setHeader('Cache-Control', 'no-store');

        logger.log({
          event: 'proxy-ip-probe',
          requestId,
          socketAddress: req.socket.remoteAddress,
          resolvedIp: req.ip,
          resolvedIps: req.ips,
          headers: {
            'x-forwarded-for': req.headers['x-forwarded-for'],
            'x-real-ip': req.headers['x-real-ip'],
            'x-vercel-forwarded-for': req.headers['x-vercel-forwarded-for'],
            'cf-connecting-ip': req.headers['cf-connecting-ip'],
            origin: req.headers.origin,
            'x-forwarded-origin': req.headers['x-forwarded-origin'],
          },
        });
      }

      next();
    });
  }

  const port = config.get('PORT', { infer: true });

  await app.listen(port);
}
void bootstrap();
