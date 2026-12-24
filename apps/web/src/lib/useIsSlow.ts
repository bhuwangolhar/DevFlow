import { useEffect, useState } from 'react';

/** True once `active` has stayed true for `delayMs`. */
export function useIsSlow(active: boolean, delayMs = 4000): boolean {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => {
      setSlow(true);
    }, delayMs);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [active, delayMs]);

  return active && slow;
}
