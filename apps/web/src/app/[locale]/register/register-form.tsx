"use client";

import {
  type ApiErrorDetail,
  apiErrorSchema,
  ERROR_CODES,
  REGISTER_VALIDATION_CODES,
  RegisterRequestSchema,
  RegisterResponseSchema,
} from "@hiveshelf/shared";
import { useTranslations } from "next-intl";
import { SubmitEvent, useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";

const inputs = [
  { name: "email", type: "email", autoComplete: "email" },
  { name: "displayName", type: "text", autoComplete: "nickname" },
  { name: "password", type: "password", autoComplete: "new-password" },
  { name: "confirmPassword", type: "password", autoComplete: "new-password" },
] as const;

const fields = [...inputs.map(({ name }) => name), "acceptTerms"] as const;
type Field = (typeof fields)[number];
type FieldErrors = Partial<Record<Field, string>>;

const knownCodes = new Set<string>(REGISTER_VALIDATION_CODES);

export function RegisterForm({ locale }: { locale: string }) {
  const t = useTranslations("auth.register");
  const formRef = useRef<HTMLFormElement>(null);
  const [accepted, setAccepted] = useState(false);
  const [pending, setPending] = useState(false);
  const [received, setReceived] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (pending) return;

    const firstError = fields.find((field) => errors[field]);
    if (!firstError) return;

    const input = formRef.current?.elements.namedItem(firstError);
    if (input instanceof HTMLElement) input.focus();
  }, [errors, pending]);

  function showErrors(details: readonly ApiErrorDetail[]) {
    const nextErrors: FieldErrors = {};
    let showGeneralError = details.length === 0;

    for (const detail of details) {
      const field = fields.find((name) => name === detail.field);
      const code = detail.code;

      if (!field || !code || !knownCodes.has(code)) {
        showGeneralError = true;
        continue;
      }

      nextErrors[field] ??= t(`errors.${code}`);
    }

    setErrors(nextErrors);
    if (showGeneralError) setFormError(t("errors.invalidForm"));
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !accepted) return;

    const form = event.currentTarget;
    const data = new FormData(form);

    setReceived(false);
    setErrors({});
    setFormError("");

    const result = RegisterRequestSchema.safeParse({
      email: data.get("email"),
      displayName: data.get("displayName"),
      password: data.get("password"),
      confirmPassword: data.get("confirmPassword"),
      acceptTerms: accepted,
      uiLocale: locale,
    });

    if (!result.success) {
      showErrors(
        result.error.issues.map((issue) => ({
          field: issue.path.join("."),
          code: issue.message,
          message: issue.message,
        })),
      );
      return;
    }

    setPending(true);

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(result.data),
        signal: AbortSignal.timeout(10_000),
      });

      if (response.status === 429) {
        const seconds = Number(response.headers.get("Retry-After"));

        setFormError(
          Number.isFinite(seconds) && seconds > 0
            ? t("errors.rateLimitedFor", { seconds })
            : t("errors.rateLimited"),
        );
        return;
      }

      const body: unknown = await response.json().catch(() => undefined);

      if (response.status === 202 && RegisterResponseSchema.safeParse(body).success) {
        form.reset();
        setAccepted(false);
        setReceived(true);
        return;
      }

      const error = apiErrorSchema.safeParse(body);

      if (
        response.status === 400 &&
        error.success &&
        error.data.code === ERROR_CODES.VALIDATION_ERROR
      ) {
        showErrors(error.data.details ?? []);
        return;
      }

      setFormError(t("errors.unavailable"));
    } catch {
      setFormError(t("errors.unconfirmed"));
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-md px-4 py-10">
      <h1 className="mb-6 text-2xl font-semibold">{t("title")}</h1>

      <form ref={formRef} method="post" noValidate onSubmit={handleSubmit}>
        <fieldset disabled={pending} className="space-y-4">
          {inputs.map(({ name, type, autoComplete }) => {
            const error = errors[name];

            return (
              <div key={name} className="space-y-1">
                <label htmlFor={`register-${name}`}>{t(`fields.${name}`)}</label>
                <input
                  id={`register-${name}`}
                  name={name}
                  type={type}
                  autoComplete={autoComplete}
                  required
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? `register-${name}-error` : undefined}
                  className="block w-full rounded border px-3 py-2"
                />
                {error && (
                  <p id={`register-${name}-error`} className="text-destructive text-sm">
                    {error}
                  </p>
                )}
              </div>
            );
          })}

          <div className="space-y-1">
            <label className="flex items-center gap-2">
              <input
                name="acceptTerms"
                type="checkbox"
                checked={accepted}
                onChange={(event) => setAccepted(event.target.checked)}
                required
                aria-invalid={Boolean(errors.acceptTerms)}
                aria-describedby={errors.acceptTerms ? "register-terms-error" : undefined}
              />
              {t("fields.acceptTerms")}
            </label>
            <Link href="/terms" className="text-sm underline">
              {t("readTerms")}
            </Link>
            {errors.acceptTerms && (
              <p id="register-terms-error" className="text-destructive text-sm">
                {errors.acceptTerms}
              </p>
            )}
          </div>

          <Button type="submit" disabled={!accepted || pending}>
            {pending ? t("sending") : t("submit")}
          </Button>
        </fieldset>
      </form>

      {formError && (
        <p role="alert" className="text-destructive mt-4">
          {formError}
        </p>
      )}
      <div role="status" className="mt-4">
        {received && <p>{t("received")}</p>}
      </div>
    </main>
  );
}
