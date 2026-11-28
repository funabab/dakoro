import { Avatar as DiceBearAvatar, Style } from "@dicebear/core";
import botttsNeutral from "@dicebear/styles/bottts-neutral.json";
import { Avatar } from "@heroui/react";
import { useMemo } from "react";

const buddyStyle = new Style(botttsNeutral);

/**
 * Buddy's avatar, drawn in the browser from the bundled DiceBear style
 * (no network request). Buddy is the user's AI partner — not Eri, the
 * brand mascot — so Eri stickers never stand in for this avatar.
 */
export function BuddyAvatar({ seed = "Buddy", label = "" }: { seed?: string; label?: string }) {
  const src = useMemo(() => new DiceBearAvatar(buddyStyle, { seed }).toDataUri(), [seed]);
  return (
    <Avatar>
      <Avatar.Image alt={label} src={src} />
      <Avatar.Fallback>B</Avatar.Fallback>
    </Avatar>
  );
}
