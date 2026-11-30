import { Button } from "@heroui/react";
import { Copy01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useRef, useState } from "react";

/**
 * A chrome:// address with its copy button. Web pages cannot link to chrome://
 * URLs, so copying is the only way to get a user there. The label reads
 * "Copy address" and becomes "Copied" for a moment.
 */
export function CopyAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function copy() {
    // No clipboard on an insecure context; the address is still selectable.
    void navigator.clipboard
      ?.writeText(address)
      .then(() => {
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => undefined);
  }

  return (
    <span className="flag-address">
      <code className="app-mono">{address}</code>
      <Button
        aria-label={copied ? "Copied" : "Copy address"}
        isIconOnly
        onPress={copy}
        size="sm"
        variant="ghost"
      >
        <HugeiconsIcon icon={copied ? Tick02Icon : Copy01Icon} size={16} strokeWidth={2} />
      </Button>
    </span>
  );
}
