/**
 * Every info tip's words, in one place so the owner can review them.
 * Most of the session setup, dashboard, shell and onboarding ones are the
 * owner's own copy (info-tips brief, round 10).
 */

/** A tip is a sentence or two, or a lead line with a short list of named lines. */
export type Tip =
  | string
  | { lead?: string; items: readonly (readonly [label: string, text: string])[] };

export const TIPS = {
  where: {
    lead: "Where you'll do the task.",
    items: [
      ["This device", "Buddy watches your screen, on this computer only"],
      ["Offline", "you're away from the screen; Buddy keeps time and checks in at the end"],
    ],
  },
  howLong:
    "A check-in point, not a deadline. When time's up, Buddy asks how it went and offers more time.",
  mode: {
    lead: "How Buddy reacts when you drift.",
    items: [
      ["Relaxed", "never nudges"],
      ["Focused", "nudges after 2 minutes off task"],
      ["Locked in", "nudges sooner"],
    ],
  },
  watching:
    "Words Buddy looks for on your screen to tell if you're on task, made from your goal. Edit or remove them; clear them all and Buddy makes new ones.",
  setup: {
    lead: "How this session runs.",
    items: [
      ["Where", "this device, where Buddy watches your screen, or offline"],
      ["How long", "a check-in point, not a deadline"],
      ["Mode", "how soon Buddy nudges you when you drift"],
    ],
  },
  buddyCallsYou:
    'The name Buddy uses when it talks to you during sessions, like "Ready when you are, Tola". You can change it later in Settings.',
  buddyLook:
    "How Buddy looks in sessions and in its small window. Eri, Dakoro's mascot, is the default. Change it any time in Settings.",
  upcoming:
    "Your routines' next sessions. Join opens from the start time until 10 minutes after; skip before it starts.",
  checkIns:
    "One square per day. Darker squares mean more completed sessions. Only completed sessions count toward your streak.",
  modelStatus:
    "Buddy's AI runs on this computer. This shows whether it's loaded and ready for a session.",
  guest:
    "As a guest, your sessions and streaks live only in this browser. Signing in with Google keeps them safe and on every device.",
  private: "Gemini Nano runs on this computer. Nothing about you is sent to download it.",
  yourVoice:
    "Chrome's speech pack lets you talk to Buddy instead of typing. It runs on this computer; your voice isn't sent anywhere.",
  routines:
    "A routine is a session on a schedule. Join opens from the start time until 10 minutes after. You can skip one before it starts.",
  routineName:
    'A short title for lists and reminders, like "Morning reading". Leave it empty and Dakoro makes one from the goal.',
  starts:
    "The first day and the start time. Each session can be joined from its start time until 10 minutes after.",
  repeats:
    "How often it runs. Pick the closest choice, then change Every, On and Ends for anything else, like every 2 weeks on Monday and Thursday.",
  ends: "When the routine stops. On: the last day it can run. After: a number of sessions, then it stops.",
  calendarFile:
    "A file for Apple Calendar, Outlook and other calendar apps. It adds this routine with a reminder at the start time.",
  timeZone:
    "Your days, streak and routines are counted in this time zone. It can change once every 30 days, and a change starts the next day.",
  yourName:
    'The name Buddy uses when it talks to you during sessions, like "Ready when you are, Tola".',
  avatar:
    "How Buddy looks in sessions and in its small window. Eri, Dakoro's mascot, is the default.",
  voiceSpeed: "How fast Buddy talks. It doesn't change what Buddy says.",
  showWords: "Shows what Buddy is saying as text while it talks. Useful with the sound off.",
  moreTime:
    "The extra minutes Buddy offers when a session reaches its end. You can still pick another amount then.",
  autoPip:
    "Buddy's small window stays on top of your other apps during a session. Turn this off to open it yourself.",
  notifications:
    "When this tab is in the background and Buddy's window is closed, a notification is the only way Buddy can nudge you.",
  loadModels:
    "Buddy's AI runs on this computer and has to load before a session. Loading when the app opens makes sessions start faster; waiting saves memory until then.",
  unloadModels:
    "Frees memory by unloading Buddy's AI after it has sat unused. It loads again when needed, which takes a moment.",
  activity:
    "Everything you do in Dakoro, newest first. It can't be cleared, which keeps streaks and awards honest. Deleting your account removes it.",
  verdict:
    "After an on-screen session, Buddy decides from what was on your screen whether the goal was done. When it can't tell, it asks you.",
  achievements:
    "Awards for milestones. Only completed sessions of 10 minutes or more count, and an award is never taken away.",
  tiers:
    "Bronze, Silver, Gold, then Diamond. Each new tier upgrades the badge, and you keep it for good.",
} as const satisfies Record<string, Tip>;
