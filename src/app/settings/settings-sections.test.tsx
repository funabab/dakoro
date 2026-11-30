import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_BUDDY_PROFILE } from "../auth/buddy-profile";
import { SettingsPage } from "./SettingsPage";
import { AccountSection, ModelsSection, NotificationsSection } from "./sections-system";
import {
  AppearanceSection,
  BuddySection,
  SessionDefaultsSection,
  TimeZoneSection,
} from "./sections-you";
import { DEFAULT_SETTINGS, type Settings } from "./settings";
import { timeZoneView } from "./time-zone";
import { type ModelState, SETTINGS_SECTIONS, type SettingsSection } from "./types";

// The account section links to the public credits page.
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    Link: ({ to, children, className }: { to: string; children: unknown; className?: string }) => (
      <a className={className} href={to}>
        {children as never}
      </a>
    ),
  };
});

afterEach(cleanup);

const NOW = Date.parse("2026-11-30T11:00:00Z");
const DAY = 86_400_000;

function props(settings: Partial<Settings> = {}) {
  return { settings: { ...DEFAULT_SETTINGS, ...settings }, onChange: vi.fn() };
}

const READY: ModelState[] = [
  { id: "nano", name: "Gemini Nano", use: "Buddy's thinking", status: "ready" },
  { id: "voice", name: "Phonon", use: "Buddy's voice", status: "ready" },
  { id: "speech", name: "Chrome's speech pack", use: "Your voice", status: "ready" },
];

describe("the settings page (layout A, one section at a time)", () => {
  function page(extra: Partial<Parameters<typeof SettingsPage>[0]> = {}) {
    const sections = Object.fromEntries(
      SETTINGS_SECTIONS.map((id) => [id, <p key={id}>{`section ${id}`}</p>]),
    ) as Record<SettingsSection, React.ReactNode>;
    return render(<SettingsPage sections={sections} {...extra} />);
  }

  it("lists the seven sections and shows one at a time", async () => {
    const user = userEvent.setup();
    const onSectionChange = vi.fn();
    page({ onSectionChange });
    const nav = screen.getByRole("navigation", { name: "Settings" });
    expect(
      within(nav)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual([
      "Appearance",
      "Time zone",
      "You and Buddy",
      "Session defaults",
      "Notifications",
      "Models and storage",
      "Account and data",
    ]);
    expect(screen.getByText("section appearance")).toBeInTheDocument();

    await user.click(within(nav).getByRole("button", { name: "Models and storage" }));
    expect(screen.getByText("section models")).toBeInTheDocument();
    expect(screen.queryByText("section appearance")).not.toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Models and storage" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(onSectionChange).toHaveBeenCalledWith("models");
  });

  it("opens on the section the address names", () => {
    page({ initial: "account" });
    expect(screen.getByText("section account")).toBeInTheDocument();
  });

  it("says Saved after a change, and offers a retry when a save fails", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const view = page({ save: "saved" });
    expect(screen.getByText("Saved")).toBeInTheDocument();

    view.unmount();
    page({ save: "failed", onRetry });
    expect(screen.getByText("Couldn't save")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe("Appearance", () => {
  it("chooses the theme and Reduce motion with the approved labels", async () => {
    const user = userEvent.setup();
    const shared = props();
    render(<AppearanceSection {...shared} />);
    await user.click(screen.getByRole("radio", { name: "Dark" }));
    expect(shared.onChange).toHaveBeenCalledWith({ theme: "dark" });

    const motion = screen.getByRole("radiogroup", { name: "Reduce motion" });
    expect(
      within(motion)
        .getAllByRole("radio")
        .map((radio) => radio.textContent),
    ).toEqual(["System", "Always"]);
    await user.click(within(motion).getByRole("radio", { name: "Always" }));
    expect(shared.onChange).toHaveBeenCalledWith({ reduceMotion: "always" });
  });
});

describe("Time zone", () => {
  const free = timeZoneView({
    zone: "Africa/Lagos",
    history: [],
    changedAt: null,
    now: NOW,
    intervalDays: 30,
  });

  it("shows the recorded zone and offers a change when one is allowed", () => {
    render(<TimeZoneSection intervalDays={30} view={free} />);
    expect(screen.getByText("Lagos · GMT+1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change" })).toBeEnabled();
  });

  it("says when the next change is allowed instead of offering one", () => {
    const locked = timeZoneView({
      zone: "Africa/Lagos",
      history: [{ zone: "Europe/Berlin", until: NOW - 9 * DAY }],
      changedAt: NOW - 10 * DAY,
      now: NOW,
      intervalDays: 30,
    });
    render(<TimeZoneSection intervalDays={30} view={locked} />);
    expect(screen.getByText("You can change it again from 20 December 2026")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change" })).toBeDisabled();
  });

  it("says a change made today applies from tomorrow", () => {
    const pending = timeZoneView({
      zone: "Asia/Tokyo",
      history: [{ zone: "Africa/Lagos", until: NOW + 12 * 3_600_000 }],
      changedAt: NOW - 1000,
      now: NOW,
      intervalDays: 30,
    });
    render(<TimeZoneSection intervalDays={30} view={pending} />);
    expect(screen.getByText("Tokyo · GMT+9")).toBeInTheDocument();
    expect(
      screen.getByText("Applies from tomorrow. Today still counts in Lagos · GMT+1."),
    ).toBeInTheDocument();
  });

  it("pauses while offline, because a change records a time (PRD 9.18)", () => {
    render(<TimeZoneSection intervalDays={30} offline view={free} />);
    expect(screen.getByRole("button", { name: "Change" })).toBeDisabled();
    expect(screen.getByText("Changing it waits until you're back online")).toBeInTheDocument();
  });

  it("says in the dialog that it applies from tomorrow and when the next change is", async () => {
    const user = userEvent.setup();
    render(<TimeZoneSection intervalDays={30} view={free} />);
    await user.click(screen.getByRole("button", { name: "Change" }));
    const dialog = await screen.findByRole("dialog", { name: "Time zone" });
    expect(
      within(dialog).getByText("Applies from tomorrow. The next change is after 30 December 2026."),
    ).toBeInTheDocument();
    // Nothing chosen yet: there is nothing to change to.
    expect(within(dialog).getByRole("button", { name: "Change time zone" })).toBeDisabled();
  });
});

describe("You and Buddy", () => {
  function buddy(extra: Partial<Parameters<typeof BuddySection>[0]> = {}) {
    const shared = props(extra.settings);
    const onProfileChange = vi.fn();
    const view = render(
      <BuddySection
        {...shared}
        onProfileChange={onProfileChange}
        profile={DEFAULT_BUDDY_PROFILE}
        voices={{ status: "loading" }}
        {...extra}
        settings={shared.settings}
      />,
    );
    return { ...shared, onProfileChange, view };
  }

  it("saves the name when focus leaves, and an empty name is Friend", async () => {
    const user = userEvent.setup();
    const { onProfileChange } = buddy();
    const name = screen.getByRole("textbox", { name: "Your name" });
    expect(name).toHaveValue("");
    expect(name).toHaveAttribute("placeholder", "Friend");

    await user.type(name, "Tola");
    fireEvent.blur(name);
    expect(onProfileChange).toHaveBeenLastCalledWith({
      ...DEFAULT_BUDDY_PROFILE,
      userName: "Tola",
    });
  });

  it("saves the name after a pause in typing, without a blur", async () => {
    const user = userEvent.setup();
    const { onProfileChange } = buddy();
    await user.type(screen.getByRole("textbox", { name: "Your name" }), "Ada");
    expect(onProfileChange).not.toHaveBeenCalled();
    await waitFor(() => expect(onProfileChange).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(onProfileChange).toHaveBeenCalledWith({ ...DEFAULT_BUDDY_PROFILE, userName: "Ada" });
  });

  it("dims the voice and its speed when Buddy doesn't speak aloud", () => {
    buddy({ settings: { ...DEFAULT_SETTINGS, speaksAloud: false } });
    const voiceRow = screen.getByText("Buddy's voice").closest(".set-row");
    expect(voiceRow).toHaveAttribute("data-off", "true");
    expect(within(voiceRow as HTMLElement).getByRole("button", { name: "Change" })).toBeDisabled();
    for (const radio of within(
      screen.getByRole("radiogroup", { name: "Voice speed" }),
    ).getAllByRole("radio")) {
      expect(radio).toBeDisabled();
    }
  });

  it("lists the model's own voices and plays one when it is chosen", async () => {
    const user = userEvent.setup();
    const onPreview = vi.fn();
    const onVoicesWanted = vi.fn();
    const voices = Array.from({ length: 37 }, (_, index) => `voice_${index + 1}`);
    const { onChange } = buddy({
      voices: { status: "ready", voices },
      onPreview,
      onVoicesWanted,
    });
    const row = screen.getByText("Buddy's voice").closest(".set-row") as HTMLElement;
    await user.click(within(row).getByRole("button", { name: "Change" }));
    expect(onVoicesWanted).toHaveBeenCalledOnce();

    const dialog = await screen.findByRole("dialog", { name: "Buddy's voice" });
    // PRD 9.15: the 37 English voices, each with a preview.
    expect(within(dialog).getAllByRole("option")).toHaveLength(37);
    await user.click(within(dialog).getByRole("option", { name: "Voice 7" }));
    expect(onPreview).toHaveBeenCalledWith("voice_7");
    // Nothing is saved until the choice is confirmed.
    expect(onChange).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Use this voice" }));
    expect(onChange).toHaveBeenCalledWith({ voice: "voice_7" });
  });

  it("says where to get the voice when it isn't on this computer", async () => {
    const user = userEvent.setup();
    buddy({ voices: { status: "missing" } });
    const row = screen.getByText("Buddy's voice").closest(".set-row") as HTMLElement;
    await user.click(within(row).getByRole("button", { name: "Change" }));
    const dialog = await screen.findByRole("dialog", { name: "Buddy's voice" });
    expect(within(dialog).getByText(/Download it under Models and storage/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Use this voice" })).toBeDisabled();
  });
});

describe("Session defaults", () => {
  it("uses the approved label More time for the extension", async () => {
    const user = userEvent.setup();
    const shared = props();
    render(<SessionDefaultsSection {...shared} maxMinutes={180} />);
    expect(screen.getByText("More time")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Locked in" }));
    expect(shared.onChange).toHaveBeenCalledWith({ defaultMode: "locked-in" });
    expect(
      screen.getByRole("switch", { name: "Open picture-in-picture automatically" }),
    ).toBeChecked();
  });

  it("offers Lounge, Trio and Guitar once music is on", async () => {
    const user = userEvent.setup();
    const off = props();
    const view = render(<SessionDefaultsSection {...off} maxMinutes={180} />);
    const tracks = screen.getByRole("radiogroup", { name: "Music track" });
    expect(
      within(tracks)
        .getAllByRole("radio")
        .map((radio) => radio.textContent),
    ).toEqual(["Lounge", "Trio", "Guitar"]);
    expect(within(tracks).getByRole("radio", { name: "Lounge" })).toBeChecked();
    expect(within(tracks).getByRole("radio", { name: "Trio" })).toBeDisabled();
    await user.click(screen.getByRole("switch", { name: "Calming music" }));
    expect(off.onChange).toHaveBeenCalledWith({ music: true });

    view.unmount();
    const on = props({ music: true });
    render(<SessionDefaultsSection {...on} maxMinutes={180} />);
    await user.click(screen.getByRole("radio", { name: "Guitar" }));
    expect(on.onChange).toHaveBeenCalledWith({ musicTrack: "guitar" });
  });
});

describe("Notifications", () => {
  it("offers a test notification only when notifications are on", async () => {
    const user = userEvent.setup();
    const onTest = vi.fn();
    const { rerender } = render(<NotificationsSection {...props()} onTest={onTest} status="on" />);
    await user.click(screen.getByRole("button", { name: "Send a test notification" }));
    expect(onTest).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Send a test notification" })).toHaveTextContent(
      "Sent",
    );

    rerender(<NotificationsSection {...props()} status="off" />);
    expect(screen.getByRole("button", { name: "Turn on" })).toBeInTheDocument();
    rerender(<NotificationsSection {...props()} status="blocked" />);
    expect(screen.getByRole("button", { name: "Send a test notification" })).toBeDisabled();
    expect(
      screen.getByText("Allow them for this site in Chrome's address bar"),
    ).toBeInTheDocument();
  });

  it("only offers the sound while notifications are on", () => {
    const { rerender } = render(<NotificationsSection {...props()} status="on" />);
    expect(screen.getByRole("switch", { name: "Notification sound" })).toBeEnabled();
    rerender(<NotificationsSection {...props()} status="off" />);
    expect(screen.getByRole("switch", { name: "Notification sound" })).toBeDisabled();
  });
});

describe("Models and storage", () => {
  it("uses the approved labels and keeps the minutes off until they apply", async () => {
    const user = userEvent.setup();
    const shared = props();
    render(<ModelsSection {...shared} models={READY} />);
    const load = screen.getByRole("radiogroup", { name: "Load the models" });
    expect(
      within(load)
        .getAllByRole("radio")
        .map((radio) => radio.textContent),
    ).toEqual(["When the app opens", "When a session starts"]);
    const unload = screen.getByRole("radiogroup", { name: "Unload the models" });
    expect(
      within(unload)
        .getAllByRole("radio")
        .map((radio) => radio.textContent),
    ).toEqual(["Never", "When unused for"]);
    expect(screen.getByRole("textbox", { name: "Minutes unused before unloading" })).toBeDisabled();

    await user.click(within(unload).getByRole("radio", { name: "When unused for" }));
    expect(shared.onChange).toHaveBeenCalledWith({ modelUnloading: "after-unused" });
  });

  it("never lets the unused minutes go below one", () => {
    const shared = props({ modelUnloading: "after-unused", unloadAfterMinutes: 1 });
    render(<ModelsSection {...shared} models={READY} />);
    const field = screen.getByRole("textbox", { name: "Minutes unused before unloading" });
    expect(field).toHaveValue("1");
    const decrease = field.parentElement?.querySelector('[slot="decrement"]');
    expect(decrease).not.toBeNull();
    expect(decrease).toBeDisabled();
  });

  it("offers Download only for a model that is missing, and never Remove", async () => {
    const user = userEvent.setup();
    const onDownload = vi.fn();
    const models: ModelState[] = [
      { id: "nano", name: "Gemini Nano", use: "Buddy's thinking", status: "ready" },
      { id: "voice", name: "Phonon", use: "Buddy's voice", status: "missing" },
      { id: "speech", name: "Chrome's speech pack", use: "Your voice", status: "failed" },
    ];
    render(<ModelsSection {...props()} models={models} onDownload={onDownload} />);
    expect(screen.getByText(/On this computer/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gemini Nano/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /remove/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Download Phonon" }));
    expect(onDownload).toHaveBeenCalledWith(models[1]);
    expect(
      screen.getByRole("button", { name: "Try downloading Chrome's speech pack" }),
    ).toBeInTheDocument();
  });

  it("shows a download's progress, and offers to turn voice input back on", () => {
    render(
      <ModelsSection
        {...props()}
        models={[
          { ...(READY[0] as ModelState), status: "downloading", fraction: 0.42 },
          { ...(READY[1] as ModelState), status: "checking" },
          { ...(READY[2] as ModelState), status: "off" },
        ]}
      />,
    );
    expect(screen.getByText(/Downloading · 42%/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Downloading Gemini Nano" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Turn on Chrome's speech pack" })).toBeEnabled();
  });
});

describe("Account and data", () => {
  it("gives a guest no sign-out, only sign-in and Delete my data", () => {
    render(<AccountSection account={{ kind: "guest" }} />);
    expect(screen.queryByRole("button", { name: /sign out/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeInTheDocument();
    expect(screen.getByText("Delete my data")).toBeInTheDocument();
  });

  it("shows a signed-in user who they are, Sign out and Delete my account and data", () => {
    render(
      <AccountSection account={{ kind: "google", name: "Tola", email: "tola@example.com" }} />,
    );
    expect(screen.getByText("tola@example.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByText("Delete my account and data")).toBeInTheDocument();
  });

  it("says what leaves the device (PRD 9.15)", () => {
    render(<AccountSection account={{ kind: "guest" }} />);
    expect(screen.getByText("Screenshots")).toBeInTheDocument();
    expect(screen.getByText("Stay on this device")).toBeInTheDocument();
    expect(screen.getByText("Sent to the judge, never stored")).toBeInTheDocument();
    expect(screen.getByText("Saved to your account")).toBeInTheDocument();
  });

  it("asks before deleting, and says so in the dialog when it fails", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    const { rerender } = render(<AccountSection account={{ kind: "guest" }} onDelete={onDelete} />);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Delete your data?")).toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Delete my data" }));
    expect(onDelete).toHaveBeenCalledOnce();

    rerender(
      <AccountSection
        account={{ kind: "guest" }}
        deleteError="Deleting stopped part-way. Some of your data is already deleted and can't be brought back. Try again to delete the rest."
        onDelete={onDelete}
      />,
    );
    expect(within(dialog).getByText(/Some of your data is already deleted/)).toBeInTheDocument();
  });

  it("links to the credits", () => {
    render(<AccountSection account={{ kind: "guest" }} />);
    expect(screen.getByRole("link", { name: "See credits" })).toHaveAttribute("href", "/credits");
  });
});
