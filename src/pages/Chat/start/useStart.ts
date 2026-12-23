import { useCallback, useEffect, useRef, useState } from 'react';
import { NEW_FOR, Findings, Site, readDashboards, readFindings, readLastLine, readSites, readStage } from './data';
import { Memory, System, recall, remember } from './memory';

/** How often the page looks again while it waits, and once the first data is there. */
export const LOOK_EVERY = 15_000;
export const LOOK_AGAIN_EVERY = 30_000;
/** The chat does not wait longer than this for the first answer. */
export const FIRST_LOOK = 4_000;

const DASHBOARDS = [
  'telopi-kubernetes-clusters',
  'telopi-kubernetes-pods',
  'telopi-kubernetes-nodes',
  'telopi-node-exporter',
  'gaas-uptime',
];

export interface Found extends Findings {
  /** The last line the first broken app wrote. */
  lastLine?: string;
}

/**
 * What stands under the question box. `checking`: not known yet. `chat`: the normal chat.
 * `nothing`: how to start. `new`: what Telopi found in the first data.
 */
export type StartView = 'checking' | 'chat' | 'nothing' | 'new';

export interface Start {
  view: StartView;
  waiting?: Memory['waiting'];
  arrivedAt?: number;
  sites: Site[];
  /** False when we could not tell which websites are checked. */
  sitesKnown: boolean;
  found?: Found;
  dashboards: Record<string, string>;
  /** The last look failed; the page keeps what it showed. */
  failed: boolean;
  now: number;
  wait: (system: System) => void;
  stopWaiting: () => void;
  hide: () => void;
}

async function find(now: number): Promise<Found> {
  const findings = await readFindings(now);
  const logs = findings.problems[0]?.logs;
  return { ...findings, lastLine: logs ? await readLastLine(logs, now).catch(() => undefined) : undefined };
}

/** Looks while `active`, that is while no conversation is open. */
export function useStart(active: boolean): Start {
  const [memory, setMemory] = useState<Memory>(recall);
  const [view, setView] = useState<StartView>(memory.done ? 'chat' : 'checking');
  const [sites, setSites] = useState<Site[]>([]);
  const [sitesKnown, setSitesKnown] = useState(false);
  const [found, setFound] = useState<Found>();
  const [dashboards, setDashboards] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(Date.now);
  // We could not tell, and nobody waits: not asked again until the page is opened again.
  const [gaveUp, setGaveUp] = useState(false);
  // The newest memory, for a look that is still on its way when it changes.
  const latest = useRef(memory);
  const shown = useRef(false);

  const update = useCallback((change: Memory) => {
    latest.current = { ...latest.current, ...change };
    remember(latest.current);
    setMemory(latest.current);
  }, []);

  const looking = active && !memory.done && !gaveUp;

  useEffect(() => {
    if (!looking) {
      return;
    }
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    // Shown at once if the first look takes long; it goes on, and a new customer still gets the start content.
    const slow = setTimeout(() => setView((v) => (v === 'checking' ? 'chat' : v)), FIRST_LOOK);

    const look = async (): Promise<number> => {
      const at = Date.now();
      const [read, checked] = await Promise.all([readStage(at), readSites(at)]);
      let stage = read;
      if (stage === 'arrived') {
        // Somebody who saw the start content or waits knows that it is new; anybody else gets the chat.
        const { arrivedAt, waiting } = latest.current;
        stage = shown.current || waiting || arrivedAt ? 'new' : 'unknown';
        if (arrivedAt && at - arrivedAt > NEW_FOR) {
          stage = 'settled';
        }
      }
      const details =
        stage === 'nothing'
          ? { sites: checked }
          : stage === 'new'
            ? {
                found: await find(at).catch(() => undefined),
                dashboards: await readDashboards(DASHBOARDS).catch(() => ({})),
              }
            : {};
      if (!live || latest.current.done) {
        return 0;
      }
      setNow(at);
      switch (stage) {
        case 'settled':
          update({ done: true });
          setView('chat');
          return 0;
        case 'unknown':
          setFailed(true);
          // Somebody who already saw the start content or waits for data keeps it; anybody else gets the chat.
          if (!shown.current && !latest.current.waiting) {
            setView('chat');
            setGaveUp(true);
            return 0;
          }
          setView((v) => (v === 'new' ? v : 'nothing'));
          return LOOK_EVERY;
        case 'nothing':
          setFailed(false);
          shown.current = true;
          if (details.sites) {
            setSites(details.sites);
          }
          setSitesKnown((known) => known || Boolean(details.sites));
          setView('nothing');
          return LOOK_EVERY;
        case 'new':
          // Data is there, also when the look at what it says failed: then the page keeps what it found before.
          setFailed(!details.found);
          shown.current = true;
          setFound((before) => details.found ?? before);
          setDashboards(details.dashboards ?? {});
          if (!latest.current.arrivedAt) {
            update({ arrivedAt: at });
          }
          setView('new');
          return LOOK_AGAIN_EVERY;
      }
    };
    let running = false;
    const loop = async () => {
      // A tab in the background asks nothing; it looks when it is shown again.
      if (running || document.hidden) {
        return;
      }
      running = true;
      clearTimeout(timer);
      const next = await look().catch(() => {
        if (live) {
          setFailed(true);
          setView((v) => (v === 'checking' ? 'chat' : v));
        }
        return LOOK_EVERY;
      });
      running = false;
      clearTimeout(slow);
      if (live && next) {
        timer = setTimeout(loop, next);
      }
    };
    document.addEventListener('visibilitychange', loop);
    loop();
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', loop);
      clearTimeout(slow);
      clearTimeout(timer);
    };
  }, [looking, update]);

  return {
    view: memory.done ? 'chat' : view,
    waiting: memory.waiting,
    arrivedAt: memory.arrivedAt,
    sites,
    sitesKnown,
    found,
    dashboards,
    failed,
    now,
    wait: (system) => {
      setNow(Date.now());
      update({ waiting: { system, at: Date.now() } });
    },
    stopWaiting: () => update({ waiting: undefined }),
    hide: () => update({ done: true }),
  };
}
