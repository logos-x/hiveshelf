import {
  Inject,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '../generated/prisma/client.ts';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.ts';
import { PrismaPg } from '@prisma/adapter-pg';
import { readFileSync } from 'fs';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(
    @Inject(ConfigService)
    config: ConfigService<Env, true>,
  ) {
    const connectionString = config.get('DATABASE_URL', {
      infer: true,
    });
    const caFile = config.get('DATABASE_SSL_CA_FILE', {
      infer: true,
    });

    if (caFile) {
      const url = new URL(connectionString);
      const sslParameters = ['sslmode', 'sslrootcert', 'sslcert', 'sslkey'];

      if (sslParameters.some((parameter) => url.searchParams.has(parameter))) {
        throw new Error(
          'When DATABASE_SSL_CA_FILE is set, remove SSL parameters from DATABASE_URL',
        );
      }
    }

    const adapter = new PrismaPg({
      connectionString,
      ssl: caFile
        ? {
            ca: readFileSync(caFile, 'utf8'),
            rejectUnauthorized: true,
          }
        : undefined,
      connectionTimeoutMillis: 15000,
      query_timeout: 5000,
      statement_timeout: 10000,
    });

    super({ adapter });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
