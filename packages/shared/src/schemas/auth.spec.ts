import { describe, expect, it } from "vitest";
import { RegisterRequestSchema, RegisterResponseSchema } from "./auth";

describe("RegisterResponseSchema", () => {
  it("accepts the neutral registration response", () => {
    expect(
      RegisterResponseSchema.safeParse({
        code: "REGISTRATION_RECEIVED",
      }).success,
    ).toBe(true);
  });

  it.each(["USER_CREATED", "EMAIL_EXISTS"])(
    "rejects a response that reveals the outcome: %s",
    (code) => {
      expect(RegisterResponseSchema.safeParse({ code }).success).toBe(false);
    },
  );

  it.each([
    { userId: "some-user-id" },
    { email: "reader@example.com" },
    { status: "UNVERIFIED" },
    { passwordHash: "sensitive-hash" },
  ])("rejects additional account data: %o", (extra) => {
    expect(
      RegisterResponseSchema.safeParse({
        code: "REGISTRATION_RECEIVED",
        ...extra,
      }).success,
    ).toBe(false);
  });
});

describe("RegisterRequestSchema password minimum", () => {
  function requestWithPassword(password: string) {
    return {
      email: "reader@example.com",
      displayName: "Độc giả",
      password,
      confirmPassword: password,
      acceptTerms: true,
    };
  }

  it.each(["", "a".repeat(7), "🔐".repeat(7)])(
    "rejects passwords shorter than 8 code points: %j",
    (password) => {
      const result = RegisterRequestSchema.safeParse(requestWithPassword(password));

      expect(result.success).toBe(false);

      if (!result.success) {
        expect(result.error.issues).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              path: ["password"],
              code: "custom",
              params: {
                validationCode: "PASSWORD_TOO_SHORT",
              },
            }),
          ]),
        );
      }
    },
  );

  it.each(["a".repeat(8), "🔐".repeat(8)])(
    "accepts passwords with exactly 8 code points: %j",
    (password) => {
      const result = RegisterRequestSchema.safeParse(requestWithPassword(password));

      expect(result.success).toBe(true);
    },
  );
});

describe("RegisterRequestSchema validation", () => {
  function validRequest() {
    return {
      email: "reader@example.com",
      displayName: "Độc giả",
      password: "Reading123!",
      confirmPassword: "Reading123!",
      acceptTerms: true,
    };
  }

  it("normalizes email/name, defaults locale and preserves passwords", () => {
    const password = "  Reading123!  ";

    const result = RegisterRequestSchema.parse({
      ...validRequest(),
      email: "  Reader@Example.COM  ",
      displayName: "  Độc giả  ",
      password,
      confirmPassword: password,
    });

    expect(result.email).toBe("reader@example.com");
    expect(result.displayName).toBe("Độc giả");
    expect(result.uiLocale).toBe("vi");
    expect(result.password).toBe(password);
    expect(result.confirmPassword).toBe(password);
  });

  it.each(["vi", "en"])("accepts locale %s", (uiLocale) => {
    const result = RegisterRequestSchema.parse({
      ...validRequest(),
      uiLocale,
    });

    expect(result.uiLocale).toBe(uiLocale);
  });

  it.each([
    {
      patch: { email: "invalid-email" },
      field: "email",
      message: "INVALID_EMAIL",
    },
    {
      patch: { email: "độcgiả@example.com" },
      field: "email",
      message: "INVALID_EMAIL",
    },
    {
      patch: { email: `${"a".repeat(245)}@example.com` },
      field: "email",
      message: "EMAIL_TOO_LONG",
    },
    {
      patch: { displayName: "   " },
      field: "displayName",
      message: "DISPLAY_NAME_REQUIRED",
    },
    {
      patch: { displayName: "🔐".repeat(101) },
      field: "displayName",
      message: "DISPLAY_NAME_TOO_LONG",
    },
    {
      patch: {
        password: "🔐".repeat(129),
        confirmPassword: "🔐".repeat(129),
      },
      field: "password",
      message: "PASSWORD_TOO_LONG",
    },
    {
      patch: { confirmPassword: "Different123!" },
      field: "confirmPassword",
      message: "PASSWORD_CONFIRMATION_MISMATCH",
    },
    {
      patch: { confirmPassword: undefined },
      field: "confirmPassword",
      message: "REQUIRED",
    },
    {
      patch: {
        email: "  Reader@Example.COM  ",
        password: "  READER@example.com  ",
        confirmPassword: "  READER@example.com  ",
      },
      field: "password",
      message: "PASSWORD_MATCHES_EMAIL",
    },
  ])("rejects invalid $field: $message", ({ patch, field, message }) => {
    const result = RegisterRequestSchema.safeParse({
      ...validRequest(),
      ...patch,
    });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: [field],
            message,
          }),
        ]),
      );
    }
  });

  it.each([false, undefined, null, "true", 1])(
    "rejects missing or non-true consent: %j",
    (acceptTerms) => {
      const result = RegisterRequestSchema.safeParse({
        ...validRequest(),
        acceptTerms,
      });

      expect(result.success).toBe(false);

      if (!result.success) {
        expect(result.error.issues).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              path: ["acceptTerms"],
              message: "TERMS_REQUIRED",
            }),
          ]),
        );
      }
    },
  );

  it.each(["fr", "", null])("rejects invalid locale: %j", (uiLocale) => {
    const result = RegisterRequestSchema.safeParse({
      ...validRequest(),
      uiLocale,
    });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: ["uiLocale"],
            message: "INVALID_LOCALE",
          }),
        ]),
      );
    }
  });

  it("accepts the name and password upper boundaries", () => {
    const result = RegisterRequestSchema.safeParse({
      ...validRequest(),
      displayName: "🔐".repeat(100),
      password: "🔐".repeat(128),
      confirmPassword: "🔐".repeat(128),
    });

    expect(result.success).toBe(true);
  });

  it.each([{ role: "ADMIN" }, { status: "ACTIVE" }, { uiLanguage: "en" }])(
    "rejects fields outside the request contract: %o",
    (extra) => {
      const result = RegisterRequestSchema.safeParse({
        ...validRequest(),
        ...extra,
      });

      expect(result.success).toBe(false);

      if (!result.success) {
        expect(result.error.issues).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              code: "unrecognized_keys",
            }),
          ]),
        );
      }
    },
  );
});
