import { Button, Drawer, Link } from "@heroui/react";
import { Menu01Icon, PlayIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { APP_NAV, type AppPage } from "./nav";
import { Sidebar, type SidebarProps } from "./Sidebar";

const DOCK_PAGES: readonly AppPage[] = ["dashboard", "routines", "activity"];

/**
 * Phone navigation: a floating dock with the three everyday destinations,
 * Start session in the middle, and Menu, which opens a drawer holding the
 * whole sidebar (achievements, settings, status and the account).
 */
export function PhoneDock(props: Omit<SidebarProps, "collapsed" | "onToggle">) {
  const [open, setOpen] = useState(false);
  const items = APP_NAV.filter((item) => DOCK_PAGES.includes(item.id));
  const link = (item: (typeof items)[number]) => (
    <Link
      aria-current={item.id === props.page ? "page" : undefined}
      className="dock__item"
      key={item.id}
      onPress={() => props.onNavigate?.(item.id)}
    >
      <HugeiconsIcon icon={item.icon} size={22} strokeWidth={1.8} />
      <span>{item.label}</span>
    </Link>
  );
  return (
    <nav aria-label="Main" className="dock">
      {items.slice(0, 2).map(link)}
      <Button
        aria-label="Start session"
        className="dock__start"
        isDisabled={props.offline}
        isIconOnly
        onPress={props.onStart}
        size="lg"
        variant="primary"
      >
        <HugeiconsIcon icon={PlayIcon} size={22} strokeWidth={2.2} />
      </Button>
      {items.slice(2).map(link)}
      <Drawer isOpen={open} onOpenChange={setOpen}>
        <Button className="dock__item" variant="ghost">
          <HugeiconsIcon icon={Menu01Icon} size={22} strokeWidth={1.8} />
          <span>Menu</span>
        </Button>
        <Drawer.Backdrop>
          <Drawer.Content placement="left">
            <Drawer.Dialog aria-label="Menu" className="dock__drawer">
              <Drawer.CloseTrigger />
              <Sidebar
                {...props}
                collapsed={false}
                onNavigate={(page) => {
                  props.onNavigate?.(page);
                  setOpen(false);
                }}
              />
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </nav>
  );
}
