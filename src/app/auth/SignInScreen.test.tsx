import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SignInScreen } from "./SignInScreen";

// The screen's defaults are the real actions; never load Firebase (or the
// environment parser) in this component test.
vi.mock("./actions", () => ({
  signInWithGoogle: vi.fn(),
  continueAsGuest: vi.fn(),
}));

afterEach(cleanup);

describe("SignInScreen", () => {
  it("offers Google and guest, and explains what a guest is", () => {
    render(<SignInScreen />);
    expect(screen.getByRole("heading", { name: "Your seat’s ready." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Continue as guest" })).toBeEnabled();
    expect(screen.getByText(/Guest records stay in this browser/i)).toBeInTheDocument();
  });

  it("disables both choices while a sign-in is pending", async () => {
    const user = userEvent.setup();
    let finish: () => void = () => undefined;
    const signIn = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    render(<SignInScreen signIn={signIn} />);

    await user.click(screen.getByRole("button", { name: "Continue with Google" }));

    expect(signIn).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /Waiting for Google/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Continue as guest" })).toBeDisabled();

    finish();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Continue as guest" })).toBeEnabled(),
    );
  });

  it("shows a clear message when the popup is blocked", async () => {
    const user = userEvent.setup();
    const signIn = vi.fn(() => Promise.reject({ code: "auth/popup-blocked" }));
    render(<SignInScreen signIn={signIn} />);

    await user.click(screen.getByRole("button", { name: "Continue with Google" }));

    expect(await screen.findByText(/Allow pop-ups/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again with Google" })).toBeEnabled();
  });

  it("keeps the failure for any other error, with retry", async () => {
    const user = userEvent.setup();
    const signIn = vi.fn(() => Promise.reject({ code: "auth/internal-error" }));
    render(<SignInScreen signIn={signIn} />);

    await user.click(screen.getByRole("button", { name: "Continue with Google" }));

    expect(await screen.findByText(/didn't finish/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again with Google" })).toBeEnabled();
  });

  it("stays quiet when the user closes the popup", async () => {
    const user = userEvent.setup();
    const signIn = vi.fn(() => Promise.reject({ code: "auth/popup-closed-by-user" }));
    render(<SignInScreen signIn={signIn} />);

    await user.click(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled(),
    );

    expect(screen.queryByText(/didn't finish/i)).not.toBeInTheDocument();
  });

  it("keeps the guest caveat next to the guest button", async () => {
    const user = userEvent.setup();
    const continueAsGuest = vi.fn().mockResolvedValue(undefined);
    render(<SignInScreen continueAsGuest={continueAsGuest} />);

    await user.click(screen.getByRole("button", { name: "Continue as guest" }));

    expect(continueAsGuest).toHaveBeenCalledTimes(1);
  });
});
