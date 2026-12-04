"use client";

import { useEffect, useState } from "react";
import { serverNow } from "./session-store";

/** Server-synchronised time, re-rendering every animation frame (or at `intervalMs`) while `active`. */
export function useServerNow(active = true, intervalMs = 0): number {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    if (intervalMs > 0) {
      timer = setInterval(() => setNow(serverNow()), intervalMs);
    } else {
      const loop = () => {
        setNow(serverNow());
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(raf);
      if (timer) clearInterval(timer);
    };
  }, [active, intervalMs]);
  return now;
}
