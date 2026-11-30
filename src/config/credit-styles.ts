/**
 * Whether Buddy's avatar picker offers the four DiceBear styles whose licence
 * (CC BY 4.0) requires a credit in the app: Adventurer and Adventurer Neutral
 * by Lisa Wischofsky, Fun Emoji by Davis Uche and Big Smile by Ashley Seo.
 *
 * This is the one decision point. `vite.config.ts` reads it to decide whether
 * the styles' data and pre-drawn faces are in the build at all, and the app
 * reads it to decide whether the picker offers them and whether a profile
 * saved with one draws it or falls back to Eri.
 *
 * It is on because the credits page (`/credits`) names each artist, the
 * licence and the source, and is linked from the site footer and from
 * Settings. Turn it off if that page, or those links, are ever removed.
 */
export const SHIP_CC_BY_AVATAR_STYLES = true;
