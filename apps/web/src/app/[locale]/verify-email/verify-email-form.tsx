"use client";

import { useTranslations } from "next-intl";
import { type SubmitEvent, useRef, useState, useSyncExternalStore } from "react";
import {
  ResendVerificationRequestSchema,
  ResendVerificationResponseSchema,
  VerifyEmailRequestSchema,
  type VerifyEmailResponse,
  VerifyEmailResponseSchema,
} from "@hiveshelf/shared";
import { Button } from "@/components/ui/button";

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);

  return () => {
    window.removeEventListener("hashchange", onChange);
  };
}

function getHashSnapshot(): string | null {
  return window.location.hash;
}

function getServerHashSnapshot(): string | null {
  return null;
}

export function VerifyEmailForm() {
  const hash = useSyncExternalStore(subscribeToHash, getHashSnapshot, getServerHashSnapshot);

  return <VerifyEmailPanel key={hash} hash={hash} />;
}

function VerifyEmailPanel({ hash }: { hash: string | null }) {
  const t = useTranslations("auth.verifyEmail");

  const inFlight = useRef(false);
  const emailInput = useRef<HTMLInputElement>(null);

  const [pending, setPending] = useState<"verify" | "resend" | null>(null);
  const [result, setResult] = useState<VerifyEmailResponse["code"] | null>(null);

  const [verifyError, setVerifyError] = useState("");
  const [resendError, setResendError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [resendReceived, setResendReceived] = useState(false);

  const values = new URLSearchParams(hash?.slice(1) ?? "").getAll("token");

  const parsedToken = VerifyEmailRequestSchema.safeParse({
    token: values.length === 1 ? values[0] : undefined,
  });

  const ready = hash !== null;
  const canVerify = ready && parsedToken.success && result === null;

  function rateLimitMessage(response: Response): string {
    const seconds = Number(response.headers.get("Retry-After"));

    return Number.isFinite(seconds) && seconds > 0
      ? t("errors.rateLimitedFor", { seconds })
      : t("errors.rateLimited");
  }

  async function handleVerify(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();

    if (inFlight.current || !canVerify || !parsedToken.success) return;

    inFlight.current = true;
    setPending("verify");
    setVerifyError("");

    try {
      const response = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(parsedToken.data),
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });

      if (response.status === 429) {
        setVerifyError(rateLimitMessage(response));
        return;
      }

      const body: unknown = await response.json().catch(() => undefined);

      const parsed = VerifyEmailResponseSchema.safeParse(body);

      if (response.status === 200 && parsed.success) {
        setResult(parsed.data.code);
        return;
      }

      setVerifyError(t("errors.unavailable"));
    } catch {
      setVerifyError(t("errors.unconfirmed"));
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  }

  async function handleResend(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();

    if (inFlight.current) return;

    const form = event.currentTarget;
    const data = new FormData(form);

    setEmailError("");
    setResendError("");
    setResendReceived(false);

    const parsed = ResendVerificationRequestSchema.safeParse({
      email: data.get("email"),
    });

    if (!parsed.success) {
      setEmailError(t("errors.invalidEmail"));
      emailInput.current?.focus();
      return;
    }

    inFlight.current = true;
    setPending("resend");

    try {
      const response = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(parsed.data),
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });

      if (response.status === 429) {
        setResendError(rateLimitMessage(response));
        return;
      }

      const body: unknown = await response.json().catch(() => undefined);

      if (response.status === 202 && ResendVerificationResponseSchema.safeParse(body).success) {
        form.reset();
        setResendReceived(true);
        return;
      }

      setResendError(t("errors.unavailable"));
    } catch {
      setResendError(t("errors.unconfirmed"));
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  }

  return (
    <main className="mx-auto w-full max-w-md px-4 py-10">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="mt-3">{t("description")}</p>

      {!ready && (
        <p role="status" className="mt-4">
          {t("loading")}
        </p>
      )}

      {ready && !parsedToken.success && (
        <p role="alert" className="mt-4">
          {t("missingToken")}
        </p>
      )}

      <form method="post" onSubmit={handleVerify} className="mt-6" aria-busy={pending === "verify"}>
        <Button type="submit" disabled={!canVerify || pending !== null} className="w-full">
          {pending === "verify" ? t("verifying") : t("confirm")}
        </Button>
      </form>

      <div role="status" aria-atomic="true" className="mt-4">
        {result && <p>{t(`results.${result}`)}</p>}
      </div>

      {verifyError && (
        <p role="alert" className="text-destructive mt-4">
          {verifyError}
        </p>
      )}

      <section aria-labelledby="resend-verification-title" className="mt-10 border-t pt-6">
        <h2 id="resend-verification-title" className="text-lg font-semibold">
          {t("resendTitle")}
        </h2>

        <p className="mt-2">{t("resendDescription")}</p>

        <form
          method="post"
          noValidate
          onSubmit={handleResend}
          aria-busy={pending === "resend"}
          className="mt-4"
        >
          <fieldset disabled={pending !== null} className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="verification-email">{t("emailLabel")}</label>

              <input
                ref={emailInput}
                id="verification-email"
                name="email"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={254}
                aria-invalid={Boolean(emailError)}
                aria-describedby={emailError ? "verification-email-error" : undefined}
                className="block w-full rounded border px-3 py-2"
              />

              {emailError && (
                <p id="verification-email-error" role="alert" className="text-destructive text-sm">
                  {emailError}
                </p>
              )}
            </div>

            <Button type="submit" disabled={pending !== null} className="w-full">
              {pending === "resend" ? t("resending") : t("resend")}
            </Button>
          </fieldset>
        </form>

        <div role="status" aria-atomic="true" className="mt-4">
          {resendReceived && <p>{t("resendReceived")}</p>}
        </div>

        {resendError && (
          <p role="alert" className="text-destructive mt-4">
            {resendError}
          </p>
        )}
      </section>
    </main>
  );
}
