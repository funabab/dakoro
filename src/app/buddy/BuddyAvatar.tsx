import { Avatar } from "@heroui/react";
import type { CSSProperties } from "react";
import { STICKER_ART } from "../../landing/sticker-art";
import { type BuddyAvatarChoice, drawAvatar, useBuddyStyle } from "./avatar";

const ERI = STICKER_ART["eri-wave"];

/**
 * Buddy's avatar: Eri by default, or the DiceBear character the user
 * picked, drawn in the browser from bundled data (no network request).
 * While a character's style loads, the round frame stays empty at its
 * final size.
 */
export function BuddyAvatar({
  avatar,
  size = 40,
  label = "",
  className,
}: {
  avatar: BuddyAvatarChoice;
  /** Width and height in CSS pixels. */
  size?: number;
  /** Alt text; leave empty when the avatar sits beside Buddy's name or words. */
  label?: string;
  className?: string;
}) {
  const styleId = avatar.kind === "dicebear" ? avatar.style : undefined;
  const style = useBuddyStyle(styleId);
  const src =
    avatar.kind === "eri"
      ? ERI.src
      : style && styleId
        ? drawAvatar(style, styleId, avatar.seed)
        : undefined;
  return (
    <Avatar
      className={["buddy-avatar", className].filter(Boolean).join(" ")}
      data-kind={avatar.kind}
      style={{ "--buddy-size": `${size}px` } as CSSProperties}
    >
      {src ? (
        <Avatar.Image
          alt={label}
          draggable={false}
          src={src}
          srcSet={avatar.kind === "eri" ? ERI.webpSrcset : undefined}
        />
      ) : null}
    </Avatar>
  );
}
