import { useEffect, useState } from "react";
import { useVoiceAnnouncement } from "./use-voice-announcement";
import type { BoardState } from "./types";

function usePreference(key: string) {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    try { setEnabled(localStorage.getItem(key) !== "0"); } catch { /* Private browsing */ }
  }, [key]);
  const toggle = () => {
    setEnabled(!enabled);
    try { localStorage.setItem(key, enabled ? "0" : "1"); } catch { /* Session only */ }
  };
  return { enabled, toggle };
}

export function useScoreFeedback(state: BoardState, busy: boolean, canEdit: boolean) {
  // Optimistic updates are visual only. Announce a point once the server accepts it.
  const [confirmed, setConfirmed] = useState(state);
  useEffect(() => {
    if (!busy) setConfirmed(state);
  }, [state, busy]);
  const voice = useVoiceAnnouncement(confirmed, "badminton.consoleVoice", canEdit);
  const vibration = usePreference("badminton.haptics");
  const motion = usePreference("badminton.scoreMotion");
  function vibrate() {
    if (vibration.enabled) {
      try { navigator.vibrate?.(18); } catch { /* Device restrictions */ }
    }
  }
  return { voice, vibration, motion, vibrate };
}
