import { useEffect, useState } from "react";

/**
 * Whether the browser has a connection (PRD 9.18). `navigator.onLine` is the
 * first answer, and the window's online/offline events keep it current while
 * the app is open. It is not a promise that Firebase can be reached; the
 * offline notice only says what the browser knows.
 */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    // The value can have changed between the first render and this effect.
    setOnline(navigator.onLine);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  return online;
}
