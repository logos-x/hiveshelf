import { describe, expect, it } from 'vitest';
import { z, ZodError } from 'zod';
import { ZodValidationPipe } from './zod-validation.pipe.js';

describe('ZodValidationPipe', () => {
  const schema = z
    .object({
      email: z.email(),
      password: z.string().min(12),
    })
    .strict();

  it('accepts valid input', () => {
    const pipe = new ZodValidationPipe(schema);

    const input = {
      email: 'developer@example.test',
      password: 'fake-password-123',
    };

    expect(pipe.transform(input)).toEqual(input);
  });

  it.each([
    undefined,
    null,
    [],
    {
      email: 'invalid-email',
      password: 'short',
    },
    {
      email: 'developer@example.test',
    },
  ])('rejects invalid input: %j', (input) => {
    const pipe = new ZodValidationPipe(schema);

    expect(() => pipe.transform(input)).toThrow(ZodError);
  });

  it('applies the unknown-field policy declared by the route schema', () => {
    const pipe = new ZodValidationPipe(schema);

    expect(() =>
      pipe.transform({
        email: 'developer@example.test',
        password: 'fake-password-123',
        role: 'admin',
      }),
    ).toThrow(ZodError);
  });

  it('returns transformed data from the schema', () => {
    const pipe = new ZodValidationPipe(
      z.object({
        page: z.coerce.number().int().positive(),
      }),
    );

    expect(pipe.transform({ page: '2' })).toEqual({ page: 2 });
  });
});
