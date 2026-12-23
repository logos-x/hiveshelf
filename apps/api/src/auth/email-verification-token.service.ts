import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';

export const EMAIL_VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export interface IssuedEmailVerificationToken {
  token: string;
  tokenHash: string;
  expiresAt: Date;
}

@Injectable()
export class EmailVerificationTokenService {
  issue(now: Date = new Date()): IssuedEmailVerificationToken {
    const token = randomBytes(32).toString('base64url');

    return {
      token,
      tokenHash: this.hash(token),
      expiresAt: new Date(now.getTime() + EMAIL_VERIFICATION_TOKEN_TTL_MS),
    };
  }

  hash(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
  }
}
