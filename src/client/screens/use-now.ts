import { useEffect, useState } from "react";

/** Cosmetic clock for countdowns, refreshed every 30 s; the server alone decides expiry (A3). */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}
