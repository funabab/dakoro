import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AuthCredential } from "firebase/auth";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GUEST_DELETE_PARTIAL, GUEST_SIGN_IN_AFTER_DELETE } from "./errors";
import { useGuestSignIn } from "./GuestSignIn";

const credential: AuthCredential = {
  providerId: "google.com",
  signInMethod: "google.com",
  toJSON: () => ({}),
};

function Harness({
  upgrade,
  switchAccount,
}: {
  upgrade: () => Promise<
    | { kind: "linked" }
    | { kind: "existing-account"; credential: AuthCredential; email: string | null }
  >;
  switchAccount: (credential: AuthCredential) => Promise<void>;
}) {
  const signIn = useGuestSignIn({ upgrade, switchAccount });
  return (
    <div>
      <button onClick={signIn.start} type="button">
        Sign in with Google
      </button>
      <p>{signIn.pending ? "working" : "idle"}</p>
      {signIn.dialog}
    </div>
  );
}

afterEach(cleanup);

describe("useGuestSignIn", () => {
  it("links a new Google account without a warning", async () => {
    const user = userEvent.setup();
    const upgrade = vi.fn(async () => ({ kind: "linked" }) as const);
    const switchAccount = vi.fn(async () => undefined);
    render(<Harness switchAccount={switchAccount} upgrade={upgrade} />);

    await user.click(screen.getByRole("button", { name: "Sign in with Google" }));

    await waitFor(() => expect(screen.getByText("idle")).toBeVisible());
    expect(upgrade).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(switchAccount).not.toHaveBeenCalled();
  });

  it("warns before deleting the guest's records, then switches accounts", async () => {
    const user = userEvent.setup();
    const upgrade = vi.fn(async () => ({
      kind: "existing-account" as const,
      credential,
      email: "ada@example.com",
    }));
    const switchAccount = vi.fn(async () => undefined);
    render(<Harness switchAccount={switchAccount} upgrade={upgrade} />);

    await user.click(screen.getByRole("button", { name: "Sign in with Google" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("This Google account already has Dakoro data");
    expect(dialog).toHaveTextContent("ada@example.com");
    expect(dialog).toHaveTextContent(/won't carry over, and will be deleted/);
    expect(switchAccount).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Sign in and delete guest data" }));

    await waitFor(() => expect(switchAccount).toHaveBeenCalledWith(credential));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("keeps the guest when they choose to stay", async () => {
    const user = userEvent.setup();
    const upgrade = vi.fn(async () => ({
      kind: "existing-account" as const,
      credential,
      email: null,
    }));
    const switchAccount = vi.fn(async () => undefined);
    render(<Harness switchAccount={switchAccount} upgrade={upgrade} />);

    await user.click(screen.getByRole("button", { name: "Sign in with Google" }));
    await screen.findByRole("alertdialog");
    await user.click(screen.getByRole("button", { name: "Stay a guest" }));

    expect(switchAccount).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("explains a blocked popup and tries again", async () => {
    const user = userEvent.setup();
    const upgrade = vi
      .fn()
      .mockRejectedValueOnce({ code: "auth/popup-blocked" })
      .mockResolvedValueOnce({ kind: "linked" });
    const switchAccount = vi.fn(async () => undefined);
    render(<Harness switchAccount={switchAccount} upgrade={upgrade} />);

    await user.click(screen.getByRole("button", { name: "Sign in with Google" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Your browser blocked the Google window");
    expect(dialog).toHaveTextContent(/pop-ups/i);

    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(upgrade).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("stays quiet when the user closes the popup", async () => {
    const user = userEvent.setup();
    const upgrade = vi.fn(async () => {
      throw { code: "auth/popup-closed-by-user" };
    });
    render(<Harness switchAccount={vi.fn(async () => undefined)} upgrade={upgrade} />);

    await user.click(screen.getByRole("button", { name: "Sign in with Google" }));

    await waitFor(() => expect(upgrade).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("tells the guest their data is gone when the switch's sign-in failed, and retries", async () => {
    const user = userEvent.setup();
    const upgrade = vi.fn(async () => ({
      kind: "existing-account" as const,
      credential,
      email: null,
    }));
    const switchAccount = vi
      .fn()
      .mockRejectedValueOnce({ code: GUEST_SIGN_IN_AFTER_DELETE })
      .mockResolvedValueOnce(undefined);
    render(<Harness switchAccount={switchAccount} upgrade={upgrade} />);

    await user.click(screen.getByRole("button", { name: "Sign in with Google" }));
    await screen.findByRole("alertdialog");
    await user.click(screen.getByRole("button", { name: "Sign in and delete guest data" }));

    const errorDialog = await screen.findByRole("alertdialog");
    expect(errorDialog).toHaveTextContent("Your guest data was deleted");
    expect(errorDialog).toHaveTextContent(/records are gone/i);
    expect(errorDialog).toHaveTextContent(/try again/i);

    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(switchAccount).toHaveBeenCalledTimes(2));
    expect(switchAccount).toHaveBeenLastCalledWith(credential);
    expect(upgrade).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("retries the switch with the same credential after a failure", async () => {
    const user = userEvent.setup();
    const upgrade = vi.fn(async () => ({
      kind: "existing-account" as const,
      credential,
      email: null,
    }));
    const switchAccount = vi
      .fn()
      .mockRejectedValueOnce({ code: "auth/network-request-failed" })
      .mockResolvedValueOnce(undefined);
    render(<Harness switchAccount={switchAccount} upgrade={upgrade} />);

    await user.click(screen.getByRole("button", { name: "Sign in with Google" }));
    await screen.findByRole("alertdialog");
    await user.click(screen.getByRole("button", { name: "Sign in and delete guest data" }));

    const errorDialog = await screen.findByRole("alertdialog");
    expect(errorDialog).toHaveTextContent("Couldn't reach Google");

    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(switchAccount).toHaveBeenCalledTimes(2));
    expect(switchAccount).toHaveBeenLastCalledWith(credential);
    expect(upgrade).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("retries when the deletion failed part-way, saying some data may be gone", async () => {
    const user = userEvent.setup();
    const upgrade = vi.fn(async () => ({
      kind: "existing-account" as const,
      credential,
      email: null,
    }));
    const switchAccount = vi
      .fn()
      .mockRejectedValueOnce({ code: GUEST_DELETE_PARTIAL })
      .mockResolvedValueOnce(undefined);
    render(<Harness switchAccount={switchAccount} upgrade={upgrade} />);

    await user.click(screen.getByRole("button", { name: "Sign in with Google" }));
    await screen.findByRole("alertdialog");
    await user.click(screen.getByRole("button", { name: "Sign in and delete guest data" }));

    const errorDialog = await screen.findByRole("alertdialog");
    expect(errorDialog).toHaveTextContent("Sign-in stopped part-way");
    expect(errorDialog).toHaveTextContent(/may already be deleted/i);

    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(switchAccount).toHaveBeenCalledTimes(2));
    expect(switchAccount).toHaveBeenLastCalledWith(credential);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });
});
