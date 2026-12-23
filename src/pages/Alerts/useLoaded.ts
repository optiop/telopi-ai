import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertsProblem, problemOf } from '../../alerts';

export interface Loaded<T> {
  /** What was read last; it stays while a later try fails. */
  data?: T;
  problem?: AlertsProblem;
  reload: () => void;
}

/** Reads at once, when the person comes back to the page, and every `every(data)` ms while it is seen (0: never). */
export function useLoaded<T>(load: () => Promise<T>, every: (data?: T) => number = () => 0): Loaded<T> {
  const [data, setData] = useState<T>();
  const [problem, setProblem] = useState<AlertsProblem>();
  /** The read under way; one that a newer page or finding replaced is dropped. */
  const current = useRef<object | undefined>(undefined);

  const reload = useCallback(() => {
    if (current.current || document.hidden) {
      return;
    }
    const mine = (current.current = {});
    const done = (then: () => void) => {
      if (current.current === mine) {
        current.current = undefined;
        then();
      }
    };
    load().then(
      (read) =>
        done(() => {
          setData(read);
          setProblem(undefined);
        }),
      (err) => done(() => setProblem(problemOf(err)))
    );
  }, [load]);

  useEffect(() => {
    reload();
    document.addEventListener('visibilitychange', reload);
    return () => {
      current.current = undefined;
      document.removeEventListener('visibilitychange', reload);
    };
  }, [reload]);

  const wait = problem && problem !== 'failed' ? 0 : every(data);
  useEffect(() => {
    if (!wait) {
      return;
    }
    const timer = setInterval(reload, wait);
    return () => clearInterval(timer);
  }, [reload, wait]);

  return { data, problem, reload };
}
