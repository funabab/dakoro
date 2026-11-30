import { Avatar as DiceBearAvatar, Style } from "@dicebear/core";
import botttsNeutral from "@dicebear/styles/bottts-neutral.json";
import { Avatar } from "@heroui/react";
import { useMemo } from "react";
import { Eri } from "../../shared/Eri";
import type { BuddyAvatarProfile } from "../auth/buddy-profile";

const buddyStyle = new Style(botttsNeutral);

/**
 * Buddy's avatar, drawn in the browser (no network request). Buddy is the
 * user's AI partner: by default it shows Eri, the mascot (owner decision,
 * 2026-11-29), or the DiceBear character the user picked. The sticker is a
 * character, so it is never clipped into a circle; the wrapper keeps the same
 * box as the DiceBear avatar so layouts do not shift between the two.
 */
export function BuddyAvatar({
  avatar,
  label = "",
  className,
}: {
  avatar: BuddyAvatarProfile;
  label?: string;
  className?: string;
}) {
  const wrapper = ["buddy-avatar", className].filter(Boolean).join(" ");
  if (avatar.kind === "eri") {
    return (
      <span className={wrapper}>
        <Eri pose="wave" size={72} />
      </span>
    );
  }
  return <DiceBearBuddy avatar={avatar} className={wrapper} label={label} />;
}

function DiceBearBuddy({
  avatar,
  label,
  className,
}: {
  avatar: Extract<BuddyAvatarProfile, { kind: "dicebear" }>;
  label: string;
  className: string;
}) {
  const src = useMemo(
    () => new DiceBearAvatar(buddyStyle, { seed: avatar.seed }).toDataUri(),
    [avatar.seed],
  );
  return (
    <span className={className}>
      <Avatar>
        <Avatar.Image alt={label} src={src} />
        <Avatar.Fallback>B</Avatar.Fallback>
      </Avatar>
    </span>
  );
}
