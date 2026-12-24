import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMessages } from "@/i18n/messages";
import enAuth from "../../../../messages/en/auth.json";
import viAuth from "../../../../messages/vi/auth.json";
import { VerifyEmailForm } from "./verify-email-form";

const token = "A".repeat(43);
const t = enAuth.verifyEmail;
const fetchMock = vi.fn<typeof fetch>();

function formElement(locale: "vi" | "en" = "en") {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale)}
      timeZone="Asia/Ho_Chi_Minh"
    >
      <VerifyEmailForm />
    </NextIntlClientProvider>
  );
}

function renderForm(locale: "vi" | "en" = "en") {
  return render(formElement(locale));
}

function confirmationForm() {
  const form = screen.getByRole("button", { name: t.confirm }).closest("form");
  if (!form) throw new Error("Expected confirmation form");
  return form;
}

function resendForm() {
  const form = screen.getByLabelText("Email").closest("form");
  if (!form) throw new Error("Expected resend form");
  return form;
}

function fillEmail(value = "reader@example.com") {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value } });
}

beforeEach(() => {
  window.history.replaceState(null, "", `/en/verify-email#token=${token}`);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("VerifyEmailForm initial rendering", () => {
  it.each(["vi", "en"] as const)(
    "renders accessible %s UI without any network request or visible token",
    (locale) => {
      const messages = locale === "vi" ? viAuth.verifyEmail : enAuth.verifyEmail;
      const { container } = renderForm(locale);

      expect(screen.getByRole("heading", { level: 1, name: messages.title })).toBeVisible();
      expect(screen.getByRole("heading", { level: 2, name: messages.resendTitle })).toBeVisible();
      expect(screen.getByRole("button", { name: messages.confirm })).toBeEnabled();
      expect(screen.getByLabelText(messages.emailLabel)).toHaveAttribute("type", "email");
      expect(container.innerHTML).not.toContain(token);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("does not POST when React StrictMode mounts the component", () => {
    render(<StrictMode>{formElement()}</StrictMode>);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("server-renders only a loading/confirmation screen with confirmation disabled", () => {
    const html = renderToString(formElement());
    const container = document.createElement("div");
    container.innerHTML = html;
    expect(container.textContent).toContain(t.loading);
    expect(container.querySelector('button[type="submit"]')).toBeDisabled();
    expect(html).not.toContain(token);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    "/en/verify-email",
    "/en/verify-email#token=short",
    `/en/verify-email#token=${token}&token=${token}`,
    `/en/verify-email?token=${token}`,
    "/en/verify-email#token=%ZZ",
  ])("keeps resend available for a missing, malformed or ambiguous token: %s", (url) => {
    window.history.replaceState(null, "", url);
    renderForm();
    expect(screen.getByRole("alert")).toHaveTextContent(t.missingToken);
    expect(screen.getByRole("button", { name: t.confirm })).toBeDisabled();
    expect(screen.getByRole("button", { name: t.resend })).toBeEnabled();
    fireEvent.submit(confirmationForm());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads an updated fragment without automatically verifying it", async () => {
    const replacement = "B".repeat(43);
    renderForm();
    act(() => {
      window.history.replaceState(null, "", `/en/verify-email#token=${replacement}`);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValue(Response.json({ code: "EMAIL_VERIFIED" }));
    fireEvent.submit(confirmationForm());
    await screen.findByText(t.results.EMAIL_VERIFIED);
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ token: replacement }));
  });
});

describe("Email confirmation", () => {
  it("clears a previous result when a new verification link is opened in the same page", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ code: "EMAIL_VERIFIED" }));
    renderForm();
    fireEvent.submit(confirmationForm());
    await screen.findByText(t.results.EMAIL_VERIFIED);

    act(() => {
      window.history.replaceState(null, "", `/en/verify-email#token=${"B".repeat(43)}`);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });

    expect(screen.queryByText(t.results.EMAIL_VERIFIED)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.confirm })).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not show an in-flight old token result against a new fragment", async () => {
    let complete!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        complete = resolve;
      }),
    );
    renderForm();
    fireEvent.submit(confirmationForm());

    act(() => {
      window.history.replaceState(null, "", `/en/verify-email#token=${"B".repeat(43)}`);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await act(async () => {
      complete(Response.json({ code: "EMAIL_VERIFIED" }));
    });

    expect(screen.queryByText(t.results.EMAIL_VERIFIED)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.confirm })).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(Object.entries(t.results))(
    "shows the translated result %s only after an explicit POST",
    async (code, message) => {
      fetchMock.mockResolvedValueOnce(Response.json({ code }));
      const { container } = renderForm();
      expect(fetchMock).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: t.confirm }));

      expect(await screen.findByText(message)).toBeVisible();
      expect(screen.getByText(message).closest('[role="status"]')).not.toBeNull();
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        "/api/auth/verify-email",
        expect.objectContaining({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
          cache: "no-store",
          signal: expect.any(AbortSignal),
        }),
      );
      expect(screen.getByRole("button", { name: t.confirm })).toBeDisabled();
      expect(screen.getByRole("button", { name: t.resend })).toBeEnabled();
      expect(container.innerHTML).not.toContain(token);
    },
  );

  it("blocks repeated submissions and resend while confirmation is pending", async () => {
    let complete!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        complete = resolve;
      }),
    );
    renderForm();
    const verify = confirmationForm();
    fillEmail();

    act(() => {
      fireEvent.submit(verify);
      fireEvent.submit(verify);
      fireEvent.submit(resendForm());
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: t.verifying })).toBeDisabled();
    expect(screen.getByRole("button", { name: t.resend })).toBeDisabled();
    expect(verify).toHaveAttribute("aria-busy", "true");
    await act(async () => {
      complete(Response.json({ code: "EMAIL_VERIFIED" }));
    });
    expect(await screen.findByText(t.results.EMAIL_VERIFIED)).toBeVisible();
  });

  it("allows confirmation retry after a network failure without logging or storing the token", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const storage = vi.spyOn(Storage.prototype, "setItem");
    fetchMock.mockRejectedValueOnce(new Error(`private-network-error ${token}`));
    renderForm();
    fireEvent.submit(confirmationForm());

    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.unconfirmed);
    expect(screen.getByRole("button", { name: t.confirm })).toBeEnabled();
    expect(screen.queryByText(token, { exact: false })).not.toBeInTheDocument();
    expect(log).not.toHaveBeenCalled();
    expect(errorLog).not.toHaveBeenCalled();
    expect(storage).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(Response.json({ code: "VERIFICATION_TOKEN_USED" }));
    fireEvent.submit(confirmationForm());
    expect(await screen.findByText(t.results.VERIFICATION_TOKEN_USED)).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("Resend verification form", () => {
  it("normalizes email, POSTs without a token and reports only neutral acceptance", async () => {
    window.history.replaceState(null, "", "/en/verify-email");
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: "VERIFICATION_EMAIL_REQUEST_RECEIVED" }, { status: 202 }),
    );
    renderForm();
    fillEmail(" Reader@Example.COM ");
    fireEvent.submit(resendForm());

    const received = await screen.findByText(t.resendReceived);
    expect(received.closest('[role="status"]')).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      "/api/auth/resend-verification",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "reader@example.com" }),
        cache: "no-store",
        signal: expect.any(AbortSignal),
      }),
    );
    expect(screen.getByLabelText("Email")).toHaveValue("");
  });

  it.each(["", "invalid", "độcgiả@example.com"])(
    "focuses and describes an invalid email without requesting: %s",
    (email) => {
      renderForm();
      fillEmail(email);
      fireEvent.submit(resendForm());
      const field = screen.getByLabelText("Email");
      expect(field).toHaveFocus();
      expect(field).toHaveAttribute("aria-invalid", "true");
      expect(field).toHaveAccessibleDescription(t.errors.invalidEmail);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("blocks repeated submissions and confirmation while resend is pending", async () => {
    let complete!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        complete = resolve;
      }),
    );
    renderForm();
    fillEmail();
    const resend = resendForm();

    act(() => {
      fireEvent.submit(resend);
      fireEvent.submit(resend);
      fireEvent.submit(confirmationForm());
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: t.resending })).toBeDisabled();
    expect(screen.getByRole("button", { name: t.confirm })).toBeDisabled();
    expect(resend).toHaveAttribute("aria-busy", "true");
    await act(async () => {
      complete(Response.json({ code: "VERIFICATION_EMAIL_REQUEST_RECEIVED" }, { status: 202 }));
    });
    expect(await screen.findByText(t.resendReceived)).toBeVisible();
  });
});

describe.each(["verify", "resend"] as const)("%s request errors", (action) => {
  function submitAction() {
    if (action === "verify") fireEvent.submit(confirmationForm());
    else {
      fillEmail();
      fireEvent.submit(resendForm());
    }
  }

  it.each([
    { value: "60", message: "Please try again in 60 seconds." },
    { value: null, message: t.errors.rateLimited },
    { value: "invalid", message: t.errors.rateLimited },
    { value: "-1", message: t.errors.rateLimited },
  ])("shows a safe Retry-After message for $value", async ({ value, message }) => {
    fetchMock.mockResolvedValueOnce(
      new Response(null, { status: 429, headers: value === null ? {} : { "Retry-After": value } }),
    );
    renderForm();
    submitAction();
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: action === "verify" ? t.confirm : t.resend }),
      ).toBeEnabled(),
    );
  });

  it.each(["server", "malformed-json", "unexpected-body", "unexpected-status"] as const)(
    "handles %s without exposing response contents",
    async (mode) => {
      const expectedCode =
        action === "verify" ? "EMAIL_VERIFIED" : "VERIFICATION_EMAIL_REQUEST_RECEIVED";
      const expectedStatus = action === "verify" ? 200 : 202;
      const response =
        mode === "malformed-json"
          ? new Response(`private-response ${token}`, { status: expectedStatus })
          : Response.json(
              mode === "unexpected-body"
                ? { code: "private-response", token }
                : { code: expectedCode },
              {
                status:
                  mode === "server" ? 503 : mode === "unexpected-status" ? 201 : expectedStatus,
              },
            );
      fetchMock.mockResolvedValueOnce(response);
      renderForm();
      submitAction();
      expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.unavailable);
      expect(screen.queryByText("private-response", { exact: false })).not.toBeInTheDocument();
      expect(screen.queryByText(token, { exact: false })).not.toBeInTheDocument();
    },
  );

  it("handles connection failure and permits another attempt", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderForm();
    submitAction();
    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.unconfirmed);
    expect(
      screen.getByRole("button", { name: action === "verify" ? t.confirm : t.resend }),
    ).toBeEnabled();
  });
});
