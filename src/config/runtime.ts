import { parseEnv } from "./env";

/** The validated environment for the running app. Import this, never import.meta.env directly. */
export const env = parseEnv(import.meta.env);
