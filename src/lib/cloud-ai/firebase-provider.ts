import type { GenerativeModel } from "firebase/ai";
import { env } from "~/config/runtime";
import { JUDGE_GENERATION_CONFIG } from "~/lib/session/judge-config";
import { type CloudAi, type CloudSchemaName, toCloudAiError } from "./types";

/**
 * Firebase AI Logic (TECH-STACK 7.5), `ONLY_IN_CLOUD` for the frame reading
 * and the key names and `PREFER_IN_CLOUD` for the judge: the provider
 * every build that ships uses. App Check and the user's sign-in token come
 * from the one Firebase app. With a hybrid mode set the SDK ignores top-level
 * model settings, so the model and the reply schema go in `inCloudParams`.
 *
 * The judge is asked exactly as before this seam existed, with the model
 * `getJudgeModel()` builds (no enforced schema; its tolerant parser reads the
 * reply). The two calls only a device
 * without Gemini Nano makes, the frame reading and the key names, get a JSON
 * schema, so a reply that does not fit never reaches the session.
 */
async function createModel(schema: CloudSchemaName): Promise<GenerativeModel> {
  const [{ getGenerativeModel, InferenceMode, Schema }, { getFirebaseAI, getJudgeModel }] =
    await Promise.all([import("firebase/ai"), import("~/lib/firebase")]);
  // The judge's model, with the settings that make its verdict the same for
  // the same log, is defined once, in `firebase.ts` (`judge-config.ts`).
  if (schema === "judge") return getJudgeModel();
  const ai = await getFirebaseAI();
  const responseSchema =
    schema === "frame"
      ? Schema.object({
          properties: {
            verdict: Schema.enumString({ enum: ["on-task", "off-task", "unsure"] }),
            note: Schema.string(),
          },
          propertyOrdering: ["verdict", "note"],
        })
      : Schema.object({
          properties: {
            keyNames: Schema.array({ items: Schema.string(), minItems: 1, maxItems: 5 }),
          },
        });
  return getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: env.VITE_JUDGE_MODEL,
      // The same never-varying settings as the judge: a frame's verdict
      // should not depend on the luck of the draw either.
      generationConfig: {
        ...JUDGE_GENERATION_CONFIG,
        responseMimeType: "application/json",
        responseSchema,
      },
    },
  });
}

export function createFirebaseCloudAi(): CloudAi {
  const models = new Map<CloudSchemaName, Promise<GenerativeModel>>();

  function modelFor(schema: CloudSchemaName): Promise<GenerativeModel> {
    let model = models.get(schema);
    if (!model) {
      model = createModel(schema).catch((error: unknown) => {
        // A failed start (App Check, the SDK chunk) is not kept: try again.
        models.delete(schema);
        throw error;
      });
      models.set(schema, model);
    }
    return model;
  }

  return {
    async generate(request) {
      try {
        const model = await modelFor(request.schema);
        // The prompt is the whole request: a string, never parts.
        const result = await model.generateContent(request.prompt);
        return result.response.text();
      } catch (error) {
        throw toCloudAiError(error);
      }
    },
  };
}
