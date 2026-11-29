import { parseEnv } from "./env";

/** The validated environment for the running app. Import this, never import.meta.env directly. */
export const env = parseEnv(import.meta.env);

/**
 * Whether Buddy's avatar picker offers the styles whose licence requires a
 * credit (CC BY 4.0: Adventurer, Adventurer Neutral, Fun Emoji, Big Smile).
 * TECH-STACK 4 keeps them out of a production build until the credits page
 * exists; development shows them so the design can be reviewed, and a
 * production build can turn them on with VITE_BUDDY_CC_BY_STYLES.
 */
export const showCreditOnlyAvatarStyles = import.meta.env.DEV || env.VITE_BUDDY_CC_BY_STYLES;
