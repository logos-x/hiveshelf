import { describe, expect, expectTypeOf, it } from "vitest";
import {
  VerifyEmailRequestSchema,
  VerifyEmailResponseSchema,
  ResendVerificationRequestSchema,
  ResendVerificationResponseSchema,
  type VerifyEmailRequest,
} from "./auth";

describe("Email verification contracts", () => {
  it("exports the request type with a token field", () => {
    expectTypeOf<VerifyEmailRequest>().toEqualTypeOf<{ token: string }>();
  });

  it("accepts a 43-character base64url token", () => {
    const token = `${"a".repeat(40)}_-9`;
    expect(VerifyEmailRequestSchema.parse({ token })).toEqual({ token });
  });

  it.each([
    undefined,
    null,
    123,
    "",
    "a".repeat(42),
    "a".repeat(44),
    "+".repeat(43),
    "/".repeat(43),
    `${"a".repeat(42)}=`,
    `${"a".repeat(43)}\n`,
  ])("rejects malformed token %j", (token) => {
    expect(VerifyEmailRequestSchema.safeParse({ token }).success).toBe(false);
  });

  it("rejects extra request fields", () => {
    expect(
      VerifyEmailRequestSchema.safeParse({ token: "a".repeat(43), userId: "id" }).success,
    ).toBe(false);
    expect(
      ResendVerificationRequestSchema.safeParse({ email: "reader@example.com", userId: "id" })
        .success,
    ).toBe(false);
  });

  it("normalizes resend email exactly like registration", () => {
    expect(ResendVerificationRequestSchema.parse({ email: " Reader@Example.COM " })).toEqual({
      email: "reader@example.com",
    });
  });

  it.each([
    undefined,
    null,
    123,
    "",
    "invalid-email",
    "độcgiả@example.com",
    `${"a".repeat(255)}@example.com`,
  ])("rejects invalid resend email %j", (email) => {
    expect(ResendVerificationRequestSchema.safeParse({ email }).success).toBe(false);
  });

  it.each([
    "EMAIL_VERIFIED",
    "VERIFICATION_TOKEN_INVALID",
    "VERIFICATION_TOKEN_EXPIRED",
    "VERIFICATION_TOKEN_USED",
    "VERIFICATION_TOKEN_REVOKED",
  ])("accepts the verification result %s", (code) => {
    expect(VerifyEmailResponseSchema.parse({ code })).toEqual({ code });
  });

  it("only permits the neutral resend response without account information", () => {
    expect(
      ResendVerificationResponseSchema.parse({ code: "VERIFICATION_EMAIL_REQUEST_RECEIVED" }),
    ).toEqual({ code: "VERIFICATION_EMAIL_REQUEST_RECEIVED" });
    for (const body of [
      { code: "EMAIL_EXISTS" },
      { code: "EMAIL_NOT_FOUND" },
      { code: "VERIFICATION_EMAIL_REQUEST_RECEIVED", email: "reader@example.com" },
    ])
      expect(ResendVerificationResponseSchema.safeParse(body).success).toBe(false);
    expect(
      VerifyEmailResponseSchema.safeParse({ code: "EMAIL_VERIFIED", email: "reader@example.com" })
        .success,
    ).toBe(false);
  });
});
