import { useCallback, useEffect, useRef, useState } from 'react';
import { Conversations, HistoryError, listConversations } from '../../history';

/**
 * The person's earlier conversations. `available` is false until the first answer says there
 * is a history here, so where there is none the chat never shows a trace of it.
 */
export function useConversations() {
  const [available, setAvailable] = useState(false);
  const [data, setData] = useState<Conversations>();
  const [failed, setFailed] = useState(false);
  // Only the newest answer counts, so a slow old one cannot bring a deleted conversation back.
  const asked = useRef(0);

  /** Resolves to true when Telopi says there is no history here. */
  const load = useCallback((): Promise<boolean> => {
    const mine = ++asked.current;
    return listConversations().then(
      (found) => {
        if (mine === asked.current) {
          setAvailable(true);
          setFailed(false);
          setData(found);
        }
        return false;
      },
      (err) => {
        if (mine !== asked.current) {
          return false;
        }
        const problem = err instanceof HistoryError ? err.problem : 'failed';
        // An outage tells nothing about whether there is a history, so the button stays as it
        // was: hidden before the first list came, and shown after it, with "Try again" inside.
        if (problem !== 'failed') {
          setAvailable(false);
        }
        setFailed(true);
        return problem !== 'failed';
      }
    );
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  /** Shows the loading state again, then loads. */
  const retry = useCallback(() => {
    setFailed(false);
    setData(undefined);
    return load();
  }, [load]);

  /** Takes a deleted conversation off the list at once, or all of them. */
  const forget = useCallback((id?: string) => {
    asked.current++;
    setData((d) => d && { ...d, list: id ? d.list.filter((c) => c.id !== id) : [] });
  }, []);

  return { available, data, failed, load, retry, forget };
}
