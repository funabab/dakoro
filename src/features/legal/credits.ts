import { BUDDY_STYLES } from "../../shared/buddy/styles";
import {
  FILM_CREDIT_LICENCE,
  FILM_CREDIT_LICENCE_URL,
  FILM_CREDIT_NAME,
  FILM_CREDIT_STUDIO,
  FILM_WATCH_URL,
} from "../landing/film";

/**
 * Everything Dakoro ships or was made with that someone else made, with its
 * author, licence and source: the data behind `/credits`. Kept as plain data
 * so a test can check it against what the repo really bundles.
 *
 * The page is more than courtesy. Four of Buddy's avatar styles and the
 * animated emoji are CC BY 4.0, which requires the credit; those entries are
 * why the styles may ship (`src/config/credit-styles.ts`).
 */
export interface Credit {
  name: string;
  /** Who made it. */
  by: string;
  /** What Dakoro uses it for, in a few words. */
  use?: string;
  licence: string;
  licenceUrl?: string;
  source?: string;
}

export interface CreditGroup {
  id: string;
  title: string;
  /** One sentence above the list. */
  lead: string;
  credits: readonly Credit[];
}

const CC_BY_4 = "https://creativecommons.org/licenses/by/4.0/";
const CC0 = "https://creativecommons.org/publicdomain/zero/1.0/";
const APACHE_2 = "https://www.apache.org/licenses/LICENSE-2.0";
const MIT = "https://opensource.org/license/mit";
const ISC = "https://opensource.org/license/isc-license-txt";
const BSD_3 = "https://opensource.org/license/bsd-3-clause";
const OFL = "https://openfontlicense.org/open-font-license-official-text/";

const DICEBEAR_STYLE_NAMES: Record<string, string> = {
  critters: "Critters",
  "fun-emoji": "Fun Emoji",
  adventurer: "Adventurer",
  sprouts: "Sprouts",
  avataaars: "Avataaars",
  "pixel-art": "Pixel Art",
  thumbs: "Thumbs",
  "big-smile": "Big Smile",
  moods: "Moods",
  "adventurer-neutral": "Adventurer Neutral",
  "bottts-neutral": "Bottts Neutral",
  "avataaars-neutral": "Avataaars Neutral",
  "pixel-art-neutral": "Pixel Art Neutral",
};

function licenceUrl(licence: string): string | undefined {
  if (licence.startsWith("CC BY 4.0")) return CC_BY_4;
  if (licence.startsWith("CC0")) return CC0;
  return undefined;
}

/** Buddy's avatar styles, straight from the list the picker draws from. */
export const AVATAR_CREDITS: readonly Credit[] = BUDDY_STYLES.map((style) => ({
  name: DICEBEAR_STYLE_NAMES[style.id] ?? style.label,
  by: style.artist,
  licence: style.licence.replace(/\.$/, ""),
  licenceUrl: licenceUrl(style.licence),
  source: style.source,
}));

export const CREDIT_GROUPS: readonly CreditGroup[] = [
  {
    id: "avatars",
    title: "Buddy's avatars",
    lead: "The characters you can pick for Buddy are drawn in your browser with DiceBear. Each style has its own artist and licence.",
    credits: [
      {
        name: "DiceBear",
        by: "Florian Körner and contributors",
        use: "The avatar library",
        licence: "MIT",
        licenceUrl: MIT,
        source: "https://www.dicebear.com",
      },
      ...AVATAR_CREDITS,
    ],
  },
  {
    id: "emoji",
    title: "Emoji",
    lead: "Buddy's faces and the streak flame are Google's Noto emoji, served from Dakoro itself.",
    credits: [
      {
        name: "Noto Animated Emoji",
        by: "Google",
        use: "The moving emoji",
        licence: "CC BY 4.0",
        licenceUrl: CC_BY_4,
        source: "https://googlefonts.github.io/noto-emoji-animation/",
      },
      {
        name: "Noto Emoji",
        by: "Google",
        use: "The still emoji, shown with reduced motion",
        licence: "Apache 2.0",
        licenceUrl: APACHE_2,
        source: "https://github.com/googlefonts/noto-emoji",
      },
    ],
  },
  {
    id: "fonts",
    title: "Fonts",
    lead: "Three typefaces, all served from Dakoro itself.",
    credits: [
      {
        name: "Baloo 2",
        by: "Ek Type",
        use: "Headings",
        licence: "SIL Open Font License 1.1",
        licenceUrl: OFL,
        source: "https://fonts.google.com/specimen/Baloo+2",
      },
      {
        name: "Atkinson Hyperlegible Next",
        by: "Braille Institute of America",
        use: "Text and controls",
        licence: "SIL Open Font License 1.1",
        licenceUrl: OFL,
        source: "https://www.brailleinstitute.org/freefont/",
      },
      {
        name: "Caveat",
        by: "Impallari Type",
        use: "Handwritten asides",
        licence: "SIL Open Font License 1.1",
        licenceUrl: OFL,
        source: "https://fonts.google.com/specimen/Caveat",
      },
      {
        name: "Fontsource",
        by: "The Fontsource authors",
        use: "The packages the fonts come in",
        licence: "MIT",
        licenceUrl: MIT,
        source: "https://fontsource.org",
      },
    ],
  },
  {
    id: "film",
    title: "The film",
    lead: "The film on the home page is a stand-in until Dakoro's own is ready. It plays from YouTube, and only after you press play.",
    credits: [
      {
        name: FILM_CREDIT_NAME,
        by: FILM_CREDIT_STUDIO,
        licence: FILM_CREDIT_LICENCE,
        licenceUrl: FILM_CREDIT_LICENCE_URL,
        source: FILM_WATCH_URL,
      },
    ],
  },
  {
    id: "sound",
    title: "Voice and music",
    lead: "Buddy speaks with a voice model that runs on your computer. The three calming tracks are Dakoro's own pieces.",
    credits: [
      {
        name: "Phonon 31M",
        by: "Gradium",
        use: "Buddy's voice, downloaded once from Hugging Face",
        licence: "Apache 2.0",
        licenceUrl: APACHE_2,
        source: "https://huggingface.co/gradium",
      },
      {
        name: "Phonon voices",
        by: "Gradium",
        use: "The voices Buddy can speak with; each is downloaded the first time you try it",
        licence: "Apache 2.0",
        licenceUrl: APACHE_2,
        source: "https://huggingface.co/gradium/phonon-voices",
      },
      {
        name: "phonon-tts",
        by: "Gradium",
        use: "Runs the voice in the browser",
        licence: "MIT or Apache 2.0",
        licenceUrl: APACHE_2,
        source: "https://www.npmjs.com/package/phonon-tts",
      },
      {
        name: "FluidR3 GM",
        by: "Frank Wen",
        use: "The instrument sounds the calming tracks were recorded with",
        licence: "MIT",
        licenceUrl: MIT,
        source: "https://packages.debian.org/sid/fluid-soundfont-gm",
      },
    ],
  },
  {
    id: "interface",
    title: "Icons and effects",
    lead: "The small pictures and the celebration when you earn an award.",
    credits: [
      {
        name: "Hugeicons (free set)",
        by: "Hugeicons",
        use: "Icons",
        licence: "MIT",
        licenceUrl: MIT,
        source: "https://hugeicons.com",
      },
      {
        name: "canvas-confetti",
        by: "Kiril Vatev",
        use: "Confetti for awards",
        licence: "ISC",
        licenceUrl: ISC,
        source: "https://github.com/catdad/canvas-confetti",
      },
      {
        name: "Motion",
        by: "Motion Division",
        use: "Animation",
        licence: "MIT",
        licenceUrl: MIT,
        source: "https://motion.dev",
      },
      {
        name: "Lenis",
        by: "darkroom.engineering",
        use: "Smooth scrolling on the home page",
        licence: "MIT",
        licenceUrl: MIT,
        source: "https://lenis.darkroom.engineering",
      },
    ],
  },
  {
    id: "software",
    title: "Built with",
    lead: "The open-source software Dakoro runs on.",
    credits: [
      {
        name: "React",
        by: "Meta and contributors",
        licence: "MIT",
        licenceUrl: MIT,
        source: "https://react.dev",
      },
      {
        name: "TanStack Start, Router, Query and Form",
        by: "Tanner Linsley and contributors",
        licence: "MIT",
        licenceUrl: MIT,
        source: "https://tanstack.com",
      },
      {
        name: "HeroUI",
        by: "NextUI Inc.",
        use: "Interface components",
        licence: "Apache 2.0",
        licenceUrl: APACHE_2,
        source: "https://heroui.com",
      },
      {
        name: "React Aria",
        by: "Adobe",
        use: "Accessible components",
        licence: "Apache 2.0",
        licenceUrl: APACHE_2,
        source: "https://react-spectrum.adobe.com/react-aria/",
      },
      {
        name: "Tailwind CSS",
        by: "Tailwind Labs",
        licence: "MIT",
        licenceUrl: MIT,
        source: "https://tailwindcss.com",
      },
      {
        name: "tw-animate-css",
        by: "Luca Bosin",
        licence: "MIT",
        licenceUrl: MIT,
        source: "https://github.com/Wombosvideo/tw-animate-css",
      },
      {
        name: "XState",
        by: "Stately",
        use: "The session's steps",
        licence: "MIT",
        licenceUrl: MIT,
        source: "https://stately.ai/docs/xstate",
      },
      {
        name: "Zod",
        by: "Colin McDonnell",
        licence: "MIT",
        licenceUrl: MIT,
        source: "https://zod.dev",
      },
      {
        name: "Firebase JavaScript SDK",
        by: "Google",
        use: "Sign-in, storage and the cloud judge",
        licence: "Apache 2.0",
        licenceUrl: APACHE_2,
        source: "https://firebase.google.com",
      },
      {
        name: "date-fns and @date-fns/tz",
        by: "Sasha Koss and contributors",
        licence: "MIT",
        licenceUrl: MIT,
        source: "https://date-fns.org",
      },
      {
        name: "rrule",
        by: "Jakub Roztocil, Lars Schöning and contributors",
        use: "Routine schedules",
        licence: "BSD 3-Clause",
        licenceUrl: BSD_3,
        source: "https://github.com/jkbrzt/rrule",
      },
      {
        name: "ics",
        by: "Adam Gibbons",
        use: "Calendar files",
        licence: "ISC",
        licenceUrl: ISC,
        source: "https://github.com/adamgibbons/ics",
      },
      {
        name: "timezones-ical-library",
        by: "Add to Calendar",
        use: "Time zones in calendar files",
        licence: "Apache 2.0",
        licenceUrl: APACHE_2,
        source: "https://github.com/add2cal/timezones-ical-library",
      },
    ],
  },
];
