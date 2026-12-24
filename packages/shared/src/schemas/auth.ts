import { z } from "zod";
import { Language } from "../enum";

export const RegisterResponseSchema = z.strictObject({
  code: z.literal("REGISTRATION_RECEIVED"),
});

export type RegisterResponse = z.infer<typeof RegisterResponseSchema>;

export const REGISTER_VALIDATION_CODES = [
  "REQUIRED",
  "INVALID_TYPE",
  "INVALID_EMAIL",
  "EMAIL_TOO_LONG",
  "DISPLAY_NAME_REQUIRED",
  "DISPLAY_NAME_TOO_LONG",
  "PASSWORD_TOO_SHORT",
  "PASSWORD_TOO_LONG",
  "PASSWORD_MATCHES_EMAIL",
  "PASSWORD_CONFIRMATION_MISMATCH",
  "TERMS_REQUIRED",
  "INVALID_LOCALE",
  "UNKNOWN_FIELD",
] as const;

export type RegisterValidationCode = (typeof REGISTER_VALIDATION_CODES)[number];

function validationIssue(code: RegisterValidationCode) {
  return {
    code: "custom" as const,
    message: code,
    params: { validationCode: code },
  };
}

function requiredString() {
  return z.string({
    error: (issue) => (issue.input === undefined ? "REQUIRED" : "INVALID_TYPE"),
  });
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

const EmailFormatSchema = z.email();

export const RegisterEmailSchema = requiredString()
  .trim()
  .toLowerCase()
  .superRefine((value, context) => {
    if (value.length > 254) context.addIssue(validationIssue("EMAIL_TOO_LONG"));

    const isAscii = /^[\x00-\x7F]+$/.test(value);

    if (!isAscii || !EmailFormatSchema.safeParse(value).success)
      context.addIssue(validationIssue("INVALID_EMAIL"));
  });

const RegisterDisplayNameSchema = requiredString()
  .trim()
  .superRefine((value, context) => {
    const length = codePointLength(value);

    if (length === 0) context.addIssue(validationIssue("DISPLAY_NAME_REQUIRED"));

    if (length > 100) context.addIssue(validationIssue("DISPLAY_NAME_TOO_LONG"));
  });

const RegisterPasswordSchema = requiredString().superRefine((value, context) => {
  const length = codePointLength(value);

  if (length < 8) context.addIssue(validationIssue("PASSWORD_TOO_SHORT"));

  if (length > 128) context.addIssue(validationIssue("PASSWORD_TOO_LONG"));
});

const RegisterConfirmPasswordSchema = requiredString().superRefine((value, context) => {
  if (codePointLength(value) > 128) context.addIssue(validationIssue("PASSWORD_TOO_LONG"));
});

export const RegisterRequestSchema = z
  .strictObject({
    email: RegisterEmailSchema,
    displayName: RegisterDisplayNameSchema,
    password: RegisterPasswordSchema,
    confirmPassword: RegisterConfirmPasswordSchema,
    acceptTerms: z.literal(true, { error: "TERMS_REQUIRED" }),
    uiLocale: z.enum([Language.VI, Language.EN], { error: "INVALID_LOCALE" }).default(Language.VI),
  })
  .superRefine((value, context) => {
    if (value.password.trim().toLowerCase() === value.email) {
      context.addIssue({
        ...validationIssue("PASSWORD_MATCHES_EMAIL"),
        path: ["password"],
      });
    }

    if (value.confirmPassword !== value.password) {
      context.addIssue({
        ...validationIssue("PASSWORD_CONFIRMATION_MISMATCH"),
        path: ["confirmPassword"],
      });
    }
  });

export type RegisterRequest = z.output<typeof RegisterRequestSchema>;

export type RegisterRequestInput = z.input<typeof RegisterRequestSchema>;

export const VerifyEmailRequestSchema = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

export const VerifyEmailResponseSchema = z.strictObject({
  code: z.enum([
    "EMAIL_VERIFIED",
    "VERIFICATION_TOKEN_INVALID",
    "VERIFICATION_TOKEN_EXPIRED",
    "VERIFICATION_TOKEN_USED",
    "VERIFICATION_TOKEN_REVOKED",
  ]),
});

export const ResendVerificationRequestSchema = z.strictObject({
  email: RegisterEmailSchema,
});

export const ResendVerificationResponseSchema = z.strictObject({
  code: z.literal("VERIFICATION_EMAIL_REQUEST_RECEIVED"),
});

export type VerifyEmailRequest = z.infer<typeof VerifyEmailRequestSchema>;

export type VerifyEmailResponse = z.infer<typeof VerifyEmailResponseSchema>;

export type ResendVerificationRequest = z.infer<typeof ResendVerificationRequestSchema>;

export type ResendVerificationResponse = z.infer<typeof ResendVerificationResponseSchema>;
