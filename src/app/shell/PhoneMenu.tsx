import { Button, Drawer } from "@heroui/react";
import { Menu01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { OverlayTips } from "../OverlayTips";
import { Sidebar, type SidebarProps } from "./Sidebar";

/**
 * Moves focus to the new page's heading once the drawer has closed and the
 * route has rendered. The drawer restores focus to its trigger when it
 * unmounts, so focusing before that would be undone; without this, choosing a
 * destination leaves focus on <body> and keyboard and screen-reader users
 * lose their place.
 */
function focusChosenPage(): void {
  let attempts = 0;
  const tick = () => {
    const drawerOpen = document.querySelector(".phone-menu__drawer") !== null;
    const main = document.getElementById("main");
    const heading = main?.querySelector("h1");
    // Wait out the drawer's 200ms exit and any cold route chunk, then fall
    // back to the main region if the page still has no heading.
    if ((drawerOpen || !heading) && attempts < 90) {
      attempts += 1;
      requestAnimationFrame(tick);
      return;
    }
    (heading ?? main)?.focus();
  };
  requestAnimationFrame(tick);
}

/**
 * Phone navigation: one compact menu button that opens a drawer holding
 * the whole sidebar (Start session, the destinations, status and the
 * account). No dock, so the content keeps the full width (owner, round 2).
 */
export function PhoneMenu(props: Omit<SidebarProps, "collapsed" | "onToggle">) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <div className="phone-menu">
      <Drawer isOpen={open} onOpenChange={setOpen}>
        <Button aria-label="Menu" className="phone-menu__button" isIconOnly variant="outline">
          <HugeiconsIcon icon={Menu01Icon} size={22} strokeWidth={2} />
        </Button>
        <Drawer.Backdrop>
          <Drawer.Content placement="left">
            <Drawer.Dialog aria-label="Menu" className="phone-menu__drawer">
              <Drawer.CloseTrigger />
              <OverlayTips>
                <Sidebar
                  {...props}
                  collapsed={false}
                  onNavigate={(page) => {
                    props.onNavigate?.(page);
                    close();
                    focusChosenPage();
                  }}
                  onSettings={() => {
                    props.onSettings?.();
                    close();
                    focusChosenPage();
                  }}
                  onStart={() => {
                    // The setup modal lives in the shell, outside the drawer, so
                    // the drawer closes first and the modal takes focus.
                    props.onStart?.();
                    close();
                  }}
                  onSignOut={props.onSignOut}
                />
              </OverlayTips>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </div>
  );
}
