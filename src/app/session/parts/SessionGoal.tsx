import { Button, Popover } from "@heroui/react";
import { useEffect, useRef, useState } from "react";

/**
 * The goal, under the session's title. A goal can be one word or several
 * paragraphs (owner, round 5), so it has a box of a fixed height: the text
 * stops after a few lines, and when it doesn't fit, "Show all" sits over
 * the end of the last line and opens the whole goal in a popover that
 * scrolls. Nothing around it moves, whatever the length. Assistive tech
 * always gets the full text, because the cut is only visual.
 */
export function SessionGoal({ goal }: { goal: string }) {
  const text = useRef<HTMLParagraphElement>(null);
  const [clipped, setClipped] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new goal needs measuring again
  useEffect(() => {
    const node = text.current;
    if (!node) return;
    const measure = () => setClipped(node.scrollHeight > node.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [goal]);
  return (
    <div className="ses-goal" data-clipped={clipped || undefined} data-part="goal">
      <p className="ses-goal__text" id="session-goal" ref={text}>
        <span className="sr-only">Goal: </span>
        {goal}
      </p>
      {clipped ? (
        <Popover>
          <Button className="ses-goal__more" size="sm" variant="ghost">
            Show all
          </Button>
          <Popover.Content className="ses-goal__pop" placement="bottom">
            <Popover.Dialog aria-label="Your goal">
              {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard */}
              <p className="ses-goal__full" tabIndex={0}>
                {goal}
              </p>
            </Popover.Dialog>
          </Popover.Content>
        </Popover>
      ) : null}
    </div>
  );
}
