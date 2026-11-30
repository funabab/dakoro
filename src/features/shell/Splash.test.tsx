import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Splash } from "./Splash";

afterEach(cleanup);

describe("Splash", () => {
  it("announces that the app is getting ready", () => {
    render(<Splash />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("Getting Dakoro ready");
  });
});
