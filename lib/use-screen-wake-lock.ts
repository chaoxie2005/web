import { useEffect, useState } from "react";

export function useScreenWakeLock(enabled: boolean) {
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    if (!enabled || !navigator.wakeLock) return;
    let current: WakeLockSentinel | undefined;
    let alive = true;
    const acquire = async () => {
      if (document.hidden || (current && !current.released)) return;
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (!alive) return void lock.release();
        current = lock;
        setAwake(true);
        lock.addEventListener("release", () => {
          if (alive && current === lock) setAwake(false);
        });
      } catch { if (alive) setAwake(false); }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", acquire);
      void current?.release();
      setAwake(false);
    };
  }, [enabled]);
  return enabled && awake;
}
