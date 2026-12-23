import { config } from '@grafana/runtime';

/**
 * What the browser remembers of the start content, for each person and organization. Nothing is
 * stored in Grafana, so nothing a customer made can change.
 */
export type System = 'server' | 'cluster' | 'docker';

export interface Memory {
  /** The Grafana has had data for a while, or the person hid the start content: never look again. */
  done?: boolean;
  /** The steps the person opened last, and when. */
  waiting?: { system: System; at: number };
  /** When this browser first saw data arrive. */
  arrivedAt?: number;
}

const SYSTEMS: System[] = ['server', 'cluster', 'docker'];

function key(): string {
  const user = config.bootData?.user;
  return `telopi-ai.start.${user?.orgId ?? 0}.${user?.id ?? 0}`;
}

export function recall(): Memory {
  try {
    const m = JSON.parse(window.localStorage.getItem(key()) ?? '{}') as Memory | null;
    const w = m?.waiting;
    return {
      done: m?.done === true,
      waiting: w && SYSTEMS.includes(w.system) && typeof w.at === 'number' ? { system: w.system, at: w.at } : undefined,
      arrivedAt: typeof m?.arrivedAt === 'number' ? m.arrivedAt : undefined,
    };
  } catch {
    return {};
  }
}

export function remember(memory: Memory): void {
  try {
    window.localStorage.setItem(key(), JSON.stringify(memory));
  } catch {
    // Without storage the page looks again on the next visit.
  }
}
