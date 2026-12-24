import { useCallback, useEffect, useRef, useState } from 'react';
import { ConnectProblem, LinkRequest, makeLink, problemOf } from '../../connect';

export interface Loaded<T> {
  data?: T;
  /** Why the last try gave nothing. What was read before stays in `data`. */
  problem?: ConnectProblem;
  reload: () => void;
}

/**
 * Reads when the page opens and when the person comes back to it, for example from the page at
 * Telopi, and every `every` milliseconds while the page is seen. 0 is never by itself.
 */
export function useLoaded<T>(load: () => Promise<T>, every: number | ((data?: T) => number) = 0): Loaded<T> {
  const [data, setData] = useState<T>();
  const [problem, setProblem] = useState<ConnectProblem>();
  const live = useRef(true);
  const running = useRef(false);

  const reload = useCallback(async () => {
    if (running.current || document.hidden) {
      return;
    }
    running.current = true;
    try {
      const read = await load();
      if (live.current) {
        setData(read);
        setProblem(undefined);
      }
    } catch (err) {
      if (live.current) {
        setProblem(problemOf(err));
      }
    }
    running.current = false;
  }, [load]);

  useEffect(() => {
    live.current = true;
    const first = setTimeout(reload);
    window.addEventListener('focus', reload);
    document.addEventListener('visibilitychange', reload);
    return () => {
      live.current = false;
      clearTimeout(first);
      window.removeEventListener('focus', reload);
      document.removeEventListener('visibilitychange', reload);
    };
  }, [reload]);

  // Asking again does not help where Connect is off or the person is no member.
  const over = problem === 'off' || problem === 'not-a-member';
  const wait = over ? 0 : typeof every === 'function' ? every(data) : every;
  useEffect(() => {
    if (!wait) {
      return;
    }
    const timer = setInterval(reload, wait);
    return () => clearInterval(timer);
  }, [reload, wait]);

  return { data, problem, reload };
}

export interface KeyLink {
  /** Asks Telopi for a link and opens it in a new tab. */
  open: (request: LinkRequest) => void;
  busy: boolean;
  problem?: ConnectProblem;
  /** The link, when the browser did not let us open a tab. */
  blocked?: string;
}

export function useKeyLink(): KeyLink {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ConnectProblem>();
  const [blocked, setBlocked] = useState<string>();

  const open = async (request: LinkRequest) => {
    // Opened within the click: a browser stops a tab that is opened later.
    const tab = window.open('', '_blank');
    setBusy(true);
    setProblem(undefined);
    setBlocked(undefined);
    try {
      const url = await makeLink(request);
      if (tab) {
        tab.opener = null;
        tab.location.replace(url);
      } else {
        setBlocked(url);
      }
    } catch (err) {
      tab?.close();
      setProblem(problemOf(err));
    }
    setBusy(false);
  };
  return { open, busy, problem, blocked };
}
