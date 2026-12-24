import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.ts';
import { EmailVerificationTokenService } from './email-verification-token.service.ts';
import { VerifyEmailResponse } from '@hiveshelf/shared';
import {
  EMAIL_VERIFICATION_ISSUE_LIMIT,
  EMAIL_VERIFICATION_ISSUE_WINDOW_MS,
} from './email-verification-policy.ts';

type IssueReason = 'registration' | 'resend';

export type VerifyEmailResult = VerifyEmailResponse;

@Injectable()
export class EmailVerificationService {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
    @Inject(EmailVerificationTokenService)
    private readonly tokens: EmailVerificationTokenService,
  ) {}

  async issueForUser(userId: string, reason: IssueReason) {
    return this.prisma.$transaction(async (tx) => {
      const users = await tx.$queryRaw<{ id: string }[]>`
        SELECT id
        FROM users
        WHERE id = ${userId}::uuid
        FOR UPDATE
      `;

      if (users.length === 0) return null;

      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          displayName: true,
          uiLocale: true,
          status: true,
          emailVerifiedAt: true,
        },
      });

      if (user.status !== 'UNVERIFIED' || user.emailVerifiedAt !== null) {
        return null;
      }

      // Registered events can be re-dispatched
      // Only the first process will issue a token
      if (reason === 'registration') {
        const existing = await tx.emailVerificationToken.findFirst({
          where: { userId },
          select: { id: true },
        });

        if (existing) return null;
      }

      const now = new Date();

      const recentCount = await tx.emailVerificationToken.count({
        where: {
          userId,
          createdAt: {
            gte: new Date(now.getTime() - EMAIL_VERIFICATION_ISSUE_WINDOW_MS),
          },
        },
      });

      if (recentCount >= EMAIL_VERIFICATION_ISSUE_LIMIT) return null;

      const issued = this.tokens.issue(now);

      await tx.emailVerificationToken.updateMany({
        where: {
          userId,
          usedAt: null,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      await tx.emailVerificationToken.create({
        data: {
          userId,
          tokenHash: issued.tokenHash,
          expiresAt: issued.expiresAt,
        },
      });

      return {
        userId: user.id,
        email: user.email,
        displayName: user.displayName,
        locale: user.uiLocale,
        token: issued.token,
        expiresAt: issued.expiresAt,
      };
    });
  }

  async verify(token: string): Promise<VerifyEmailResult> {
    const tokenHash = this.tokens.hash(token);

    return this.prisma.$transaction(async (tx) => {
      // Find the user who owns the token first to know the row to lock
      const candidate = await tx.emailVerificationToken.findUnique({
        where: { tokenHash },
        select: { userId: true },
      });

      if (!candidate) {
        return { code: 'VERIFICATION_TOKEN_INVALID' };
      }

      // Same key and same order as issueForUser()
      const users = await tx.$queryRaw<{ id: string }[]>`
        SELECT id
        FROM users
        WHERE id = ${candidate.userId}::uuid
        FOR UPDATE
      `;

      if (users.length === 0) {
        return { code: 'VERIFICATION_TOKEN_INVALID' };
      }

      // Read again after retrieving the key: another resend/verify may have just completed
      const stored = await tx.emailVerificationToken.findUnique({
        where: { tokenHash },
      });

      if (!stored) return { code: 'VERIFICATION_TOKEN_INVALID' };

      if (stored.usedAt !== null) return { code: 'VERIFICATION_TOKEN_USED' };

      if (stored.revokedAt !== null)
        return { code: 'VERIFICATION_TOKEN_REVOKED' };

      const now = new Date();

      if (stored.expiresAt.getTime() <= now.getTime())
        return { code: 'VERIFICATION_TOKEN_EXPIRED' };

      const consumed = await tx.emailVerificationToken.updateMany({
        where: {
          id: stored.id,
          usedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          usedAt: now,
        },
      });

      if (consumed.count !== 1) return { code: 'VERIFICATION_TOKEN_INVALID' };

      // Don't overwrite existing authentication times
      await tx.user.updateMany({
        where: {
          id: stored.userId,
          emailVerifiedAt: null,
        },
        data: {
          emailVerifiedAt: now,
        },
      });

      // The condition is right in UPDATE to keep other status intact
      await tx.user.updateMany({
        where: {
          id: stored.userId,
          status: 'UNVERIFIED',
        },
        data: {
          status: 'ACTIVE',
        },
      });

      return { code: 'EMAIL_VERIFIED' };
    });
  }
}
