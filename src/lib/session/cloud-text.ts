import type { CloudAi } from "~/lib/cloud-ai";
import type { NanoClient } from "./nano";

/**
 * The key names on a device without Gemini Nano (PRD 9.4, addendum to 8.2):
 * the same prompt the on-device model gets, sent to the cloud instead. It is
 * built from the goal and nothing else, and the goal has to go to the cloud
 * anyway for the frame readings to mean anything.
 *
 * It has the shape of the Nano client's `generate`, so the key-names adapter
 * runs unchanged. It answers key names only: Buddy's conversation is never
 * sent to the cloud (there is none on this route), and a request that
 * carries an image is refused before any provider sees it.
 */
export function createCloudKeyNames(
  cloud: () => Promise<Pick<CloudAi, "generate">>,
): Pick<NanoClient, "generate" | "availability"> {
  // One answer per goal: retyping the same goal does not spend another call.
  const answers = new Map<string, string>();

  return {
    async availability() {
      return "available";
    },

    async generate(request) {
      if (request.image) throw new Error("An image can never be sent to the cloud.");
      if (request.schema !== "key-names") {
        throw new Error(`The cloud route does not answer "${request.schema}" requests.`);
      }
      const known = answers.get(request.prompt);
      if (known !== undefined) return known;
      const text = await (await cloud()).generate({ schema: "key-names", prompt: request.prompt });
      if (answers.size >= 20) answers.clear();
      answers.set(request.prompt, text);
      return text;
    },
  };
}
