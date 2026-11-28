import { Link } from "@heroui/react";
import { STICKER_ART } from "../landing/sticker-art";

export function SiteFooter() {
  return (
    <footer className="border-t border-[var(--border)]">
      <div className="mx-auto grid w-full max-w-7xl gap-8 px-5 py-12 sm:px-10 md:grid-cols-[1fr_auto] md:items-end">
        <div className="max-w-xl">
          <p className="font-display text-h3 font-bold">
            Dakoro (da-KOH-roh), from the Yoruba ìdákọ̀ró, “anchor”.
          </p>
          <p className="text-body mt-3">Made for #BuildHybridAI 2026 · See our submission</p>
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
            <li>
              <Link href="https://github.com/funabab/dakoro" rel="noopener" target="_blank">
                Source code
              </Link>
            </li>
            <li>
              <Link href="/privacy">Privacy</Link>
            </li>
            <li>
              <Link href="/terms">Terms</Link>
            </li>
          </ul>
          <p className="text-small mt-4 text-[var(--muted)]">© 2026 Funsho Abdullahi</p>
        </div>
        <img
          alt=""
          className="h-24 w-24 justify-self-start md:justify-self-end"
          height={STICKER_ART["eri-sleep"].height}
          loading="lazy"
          src={STICKER_ART["eri-sleep"].src}
          width={STICKER_ART["eri-sleep"].width}
        />
      </div>
    </footer>
  );
}
