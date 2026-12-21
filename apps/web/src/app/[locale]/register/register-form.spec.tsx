import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMessages } from "@/i18n/messages";
import { RegisterForm } from "./register-form";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children }: ComponentProps<"a">) => <a href={href}>{children}</a>,
}));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderForm() {
  render(
    <NextIntlClientProvider locale="en" messages={loadMessages("en")} timeZone="Asia/Ho_Chi_Minh">
      <RegisterForm locale="en" />
    </NextIntlClientProvider>,
  );
}

function fillForm(confirmPassword = "Reading123!") {
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "reader@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Display name"), {
    target: { value: "Reader" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "Reading123!" },
  });
  fireEvent.change(screen.getByLabelText("Confirm password"), {
    target: { value: confirmPassword },
  });
  fireEvent.click(screen.getByRole("checkbox", { name: "I agree to the terms" }));
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
}

describe("RegisterForm", () => {
  it("shows the local confirmation error and focuses the field", async () => {
    renderForm();
    fillForm("Different123!");
    submit();

    const message = "Password confirmation does not match.";
    await screen.findByText(message);

    const field = screen.getByLabelText("Confirm password");

    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(message);
    expect(field).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    {
      field: "email",
      label: "Email",
      code: "INVALID_EMAIL",
      translation: "Enter a valid email address.",
    },
    {
      field: "displayName",
      label: "Display name",
      code: "DISPLAY_NAME_REQUIRED",
      translation: "Enter a display name.",
    },
    {
      field: "password",
      label: "Password",
      code: "PASSWORD_MATCHES_EMAIL",
      translation: "Password must differ from your email address.",
    },
    {
      field: "confirmPassword",
      label: "Confirm password",
      code: "PASSWORD_CONFIRMATION_MISMATCH",
      translation: "Password confirmation does not match.",
    },
    {
      field: "acceptTerms",
      label: "I agree to the terms",
      code: "TERMS_REQUIRED",
      translation: "Please agree to the terms.",
    },
  ])("maps the API error to $field", async ({ field, label, code, translation }) => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        {
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "Validation failed",
          details: [{ field, code, message: code }],
          requestId: "register-test-400",
        },
        { status: 400 },
      ),
    );

    renderForm();
    fillForm();
    submit();

    await screen.findByText(translation);

    const input = screen.getByLabelText(label);

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      "/api/auth/register",
      expect.objectContaining({ method: "POST" }),
    );
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription(translation);
    expect(input).toHaveFocus();
  });

  it.each([
    {
      headers: new Headers({ "Retry-After": "60" }),
      message: "Please try again in 60 seconds.",
    },
    { headers: new Headers(), message: "Please try again later." },
  ])("shows the rate limit message: $message", async ({ headers, message }) => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 429, headers }));

    renderForm();
    fillForm();
    submit();

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows an unconfirmed result on network failure and lets the user retry", async () => {
    let rejectRequest!: (error: Error) => void;
    fetchMock.mockReturnValueOnce(
      new Promise<Response>((_, reject) => {
        rejectRequest = reject;
      }),
    );

    renderForm();
    fillForm();
    submit();

    expect(screen.getByRole("button", { name: "Sending…" })).toBeDisabled();

    await act(async () => {
      rejectRequest(new TypeError("Failed to fetch"));
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn’t confirm the result. You can try submitting again.",
    );
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
