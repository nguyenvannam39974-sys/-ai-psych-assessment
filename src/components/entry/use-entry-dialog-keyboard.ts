"use client";

import { useEffect, type RefObject } from "react";

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

function displayed(node: HTMLElement) {
  return node.getClientRects().length > 0 && getComputedStyle(node).visibility !== "hidden";
}

/** Scope keyboard support to the two existing dialogs from the workbench route. */
export function useEntryDialogKeyboard(enabled: boolean, hostRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (!enabled || !hostRef.current) return;
    const host = hostRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    let activeDialog: HTMLElement | null = null;

    function identifyActive() {
      const dialogs = [...host.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')].filter(displayed);
      return dialogs.at(-1) ?? null;
    }

    function setDialogFocus() {
      const latest = identifyActive();
      if (!latest || latest === activeDialog) return;
      activeDialog = latest;
      latest.setAttribute("tabindex", "-1");
      latest.focus({ preventScroll: true });
    }

    function onKey(event: KeyboardEvent) {
      const dialog = identifyActive();
      if (!dialog) return;
      if (event.key === "Escape" && !event.defaultPrevented) {
        const button = dialog.querySelector<HTMLButtonElement>('button[aria-label^="关闭"]:not([disabled])');
        if (button) { event.preventDefault(); event.stopPropagation(); button.click(); }
        return;
      }
      if (event.key !== "Tab") return;
      const stops = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) =>
        node.tabIndex >= 0 && displayed(node) && !node.closest("[inert]"));
      if (!stops.length) {
        event.preventDefault();
        dialog.focus({ preventScroll: true });
        return;
      }
      const first = stops[0]!;
      const last = stops.at(-1)!;
      const focused = document.activeElement;
      if (focused === dialog || !dialog.contains(focused)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && focused === first) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && focused === last) {
        event.preventDefault(); first.focus();
      }
    }

    const observer = new MutationObserver(setDialogFocus);
    observer.observe(host, { childList: true, subtree: true });
    document.addEventListener("keydown", onKey);
    const frame = requestAnimationFrame(setDialogFocus);
    return () => {
      observer.disconnect();
      document.removeEventListener("keydown", onKey);
      cancelAnimationFrame(frame);
      if (previousFocus?.isConnected && !identifyActive()) previousFocus.focus({ preventScroll: true });
    };
  }, [enabled, hostRef]);
}
