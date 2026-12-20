import { useEffect } from "react";
import type { Side } from "./types";

export function useScoreShortcuts({
  disabled, swapped, point, undo, focus,
}: {
  disabled: boolean;
  swapped: boolean;
  point: (side: Side) => void;
  undo: () => void;
  focus: () => void;
}) {
  useEffect(() => {
    if (disabled) return;
    const handle = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey ||
          event.altKey || event.metaKey || event.shiftKey || document.querySelector("dialog[open]")) return;
      if (event.target instanceof Element &&
          event.target.closest("input,textarea,select,[contenteditable],video,.replay-player,[role=menu]")) return;
      switch (event.key.toLowerCase()) {
        case "a": point(swapped ? "B" : "A"); break;
        case "d": point(swapped ? "A" : "B"); break;
        case "z": undo(); break;
        case "f": focus(); break;
        default: return;
      }
      event.preventDefault();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [disabled, swapped, point, undo, focus]);
}
