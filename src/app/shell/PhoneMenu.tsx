import { Button, Drawer } from "@heroui/react";
import { Menu01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { Sidebar, type SidebarProps } from "./Sidebar";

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
              <Sidebar
                {...props}
                collapsed={false}
                onNavigate={(page) => {
                  props.onNavigate?.(page);
                  close();
                }}
                onSettings={() => {
                  props.onSettings?.();
                  close();
                }}
                onSignOut={props.onSignOut}
              />
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </div>
  );
}
