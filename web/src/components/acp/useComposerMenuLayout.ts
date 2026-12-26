import { useLayoutEffect, useState, type RefObject } from "react";

// The floor only picks the open direction; height always clamps to the available space.
const MENU_MAX_HEIGHT_CAP = 640;
const MENU_MAX_HEIGHT_FLOOR = 120;
const MENU_VIEWPORT_MARGIN = 8;

interface MenuLayout {
  direction: "up" | "down";
  maxHeight: number;
}

const DEFAULT_MENU_LAYOUT: MenuLayout = { direction: "up", maxHeight: MENU_MAX_HEIGHT_CAP };

/** Open upward when a floor's worth of room exists, else toward the roomier side.
 *  Uses the visual viewport: iOS `innerHeight` ignores the keyboard, and a zoom offset
 *  shifts both visible edges. */
function computeMenuLayout(rect: DOMRect, viewportHeight: number, viewportTop = 0): MenuLayout {
  const spaceAbove = rect.top - viewportTop - MENU_VIEWPORT_MARGIN;
  const spaceBelow = viewportTop + viewportHeight - rect.bottom - MENU_VIEWPORT_MARGIN;
  let direction: "up" | "down";
  let available: number;
  if (spaceAbove >= MENU_MAX_HEIGHT_FLOOR) {
    direction = "up";
    available = spaceAbove;
  } else if (spaceBelow >= MENU_MAX_HEIGHT_FLOOR || spaceBelow > spaceAbove) {
    direction = "down";
    available = spaceBelow;
  } else {
    direction = "up";
    available = spaceAbove;
  }
  return { direction, maxHeight: Math.max(0, Math.min(MENU_MAX_HEIGHT_CAP, available)) };
}

export function useComposerMenuLayout(
  open: boolean,
  ref: RefObject<HTMLElement | null>,
  popoverRef?: RefObject<HTMLElement | null>,
) {
  const [layout, setLayout] = useState<MenuLayout>(DEFAULT_MENU_LAYOUT);
  // visualViewport events catch the soft keyboard, which fires no window resize.
  useLayoutEffect(() => {
    if (!open) return;
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    const recompute = () => {
      const anchor = popoverRef?.current?.offsetParent ?? ref.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const header = parseInt(getComputedStyle(anchor).getPropertyValue("--phone-overlay-top"), 10) || 0;
      setLayout(computeMenuLayout(rect, (vv?.height ?? window.innerHeight) - header, (vv?.offsetTop ?? 0) + header));
    };
    recompute();
    window.addEventListener("resize", recompute);
    window.addEventListener("scroll", recompute, true);
    vv?.addEventListener("resize", recompute);
    vv?.addEventListener("scroll", recompute);
    return () => {
      window.removeEventListener("resize", recompute);
      window.removeEventListener("scroll", recompute, true);
      vv?.removeEventListener("resize", recompute);
      vv?.removeEventListener("scroll", recompute);
    };
  }, [open, ref, popoverRef]);
  return {
    className: layout.direction === "up" ? "bottom-full mb-1" : "top-full mt-1",
    style: { maxHeight: layout.maxHeight },
  };
}
