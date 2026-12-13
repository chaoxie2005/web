import { useEffect, useState } from "react";
import { formatClock } from "@/lib/scoring";

export function MatchTimer({ start, finish }: { start: string; finish?: string | null }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    let timer: number;
    const update = () => {
      window.clearInterval(timer);
      if (document.hidden) return;
      setNow(Date.now());
      if (!finish) timer = window.setInterval(() => setNow(Date.now()), 1000);
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [finish]);
  const end = finish ? Date.parse(finish) : now;
  return <span className="tabular-nums text-chalk">{end ? formatClock(end-Date.parse(start)) : "--:--"}</span>;
}
