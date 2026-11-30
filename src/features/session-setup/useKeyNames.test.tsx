import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareKeyNames } from "./setup";
import { type KeyNamesNano, useKeyNames } from "./useKeyNames";

afterEach(cleanup);

function Harness({ goal, nano }: { goal: string; nano: KeyNamesNano }) {
  const { names, preparing } = useKeyNames(goal, nano);
  return <p>{preparing ? "preparing" : names.join(", ")}</p>;
}

function nano(reply: string): KeyNamesNano {
  return {
    availability: async () => "available",
    generate: vi.fn<KeyNamesNano["generate"]>(async () => reply),
  };
}

describe("key names prepared for the Watching-for line", () => {
  it("uses the model's names once typing pauses", async () => {
    const model = nano('{"keyNames":["thesis","chapter 3"]}');
    render(<Harness goal="Finish thesis chapter 3" nano={model} />);
    expect(screen.getByText("preparing")).toBeInTheDocument();
    expect(await screen.findByText("thesis, chapter 3", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(model.generate).toHaveBeenCalledTimes(1);
  });

  it("uses the word split only when Nano cannot run there", async () => {
    const model: KeyNamesNano = {
      availability: async () => "unavailable",
      generate: vi.fn<KeyNamesNano["generate"]>(async () => "{}"),
    };
    const fallback = prepareKeyNames("Finish thesis chapter 3").join(", ");
    render(<Harness goal="Finish thesis chapter 3" nano={model} />);
    expect(await screen.findByText(fallback)).toBeInTheDocument();
    expect(model.generate).not.toHaveBeenCalled();
  });

  it("leaves the names empty rather than guessing when the model gives none", async () => {
    const model: KeyNamesNano = {
      availability: async () => "available",
      generate: vi.fn<KeyNamesNano["generate"]>(async () => "not json"),
    };
    render(<Harness goal="Clear my inbox" nano={model} />);
    await waitFor(() => expect(screen.queryByText("preparing")).toBeNull(), { timeout: 3000 });
    expect(screen.getByText("", { selector: "p" })).toBeEmptyDOMElement();
    expect(screen.queryByText(prepareKeyNames("Clear my inbox").join(", "))).toBeNull();
  });
});
