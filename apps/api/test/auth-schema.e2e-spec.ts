import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.ts';
import { Role } from '@hiveshelf/shared';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  inject,
  it,
} from 'vitest';

describe('Auth database schema', () => {
  let prisma: PrismaClient;

  // Fixture riêng cho test cấu trúc DB, không phải mật khẩu người dùng.
  // Kiểm chứng băm argon2 sẽ thực hiện ở test nghiệp vụ sau.
  const fixtureHash = `schema-test-${randomUUID()}`;

  function userData(email = `${randomUUID()}@example.com`) {
    return {
      email,
      displayName: 'Độc giả',
      passwordHash: fixtureHash,
    };
  }

  beforeAll(async () => {
    prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: inject('testDatabaseUrl'),
      }),
    });

    await prisma.$connect();
  });

  afterEach(async () => {
    await prisma.user.deleteMany({
      where: { passwordHash: fixtureHash },
    });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('has exactly the four seeded roles', async () => {
    const roles = await prisma.role.findMany({
      select: { code: true },
    });

    expect(roles.map((role) => role.code).sort()).toEqual(
      Object.values(Role).sort(),
    );
  });

  it('creates an UNVERIFIED user with vi locale and READER', async () => {
    const user = await prisma.user.create({
      data: {
        ...userData(),
        userRoles: {
          create: {
            role: {
              connect: { code: Role.READER },
            },
          },
        },
      },
      include: {
        userRoles: { include: { role: true } },
      },
    });

    expect(user.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(user.status).toBe('UNVERIFIED');
    expect(user.uiLocale).toBe('vi');
    expect(user.emailVerifiedAt).toBeNull();
    expect(user.createdAt).toBeInstanceOf(Date);
    expect(user.updatedAt).toBeInstanceOf(Date);
    expect(user.userRoles).toHaveLength(1);
    expect(user.userRoles[0]?.role.code).toBe(Role.READER);
  });

  it('rejects duplicate normalized emails', async () => {
    const data = userData();

    await prisma.user.create({ data });

    await expect(prisma.user.create({ data })).rejects.toMatchObject({
      code: 'P2002',
    });

    expect(await prisma.user.count({ where: { email: data.email } })).toBe(1);
  });

  it.each([
    'Reader@example.com',
    ' reader@example.com',
    'reader@example.com ',
    'reader\t@example.com',
    'độcgiả@example.com',
  ])('rejects non-normalized email at DB level: %j', async (email) => {
    await expect(
      prisma.user.create({ data: userData(email) }),
    ).rejects.toMatchObject({
      code: 'P2039',
      meta: {
        driverAdapterError: {
          cause: {
            originalCode: '23514',
            originalMessage: expect.stringContaining(
              'users_email_normalized_check',
            ),
          },
        },
      },
    });

    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });

  it('rolls back the user when role assignment fails', async () => {
    const data = userData();

    await expect(
      prisma.$transaction(async (tx) => {
        const user = await tx.user.create({ data });

        await tx.userRole.create({
          data: {
            userId: user.id,
            roleId: randomUUID(),
          },
        });
      }),
    ).rejects.toMatchObject({ code: 'P2003' });

    expect(await prisma.user.count({ where: { email: data.email } })).toBe(0);
  });
});
