import { lastValueFrom } from 'rxjs';
import { getBackendSrv } from '@grafana/runtime';
import { findDataSource } from '../../../dataSources';

/**
 * What a new customer's Grafana holds, read with the person's own rights through Grafana's
 * data sources. Everything here only reads.
 */

const DAY = 24 * 60 * 60 * 1000;
/** Data older than this means the Grafana is no longer new. */
export const NEW_FOR = DAY;
/** How far back "older data" is looked for: metrics and logs, and requests, which are kept for a week. */
const LOOK_BACK = 30 * DAY;
const LOOK_BACK_REQUESTS = 7 * DAY;

/**
 * Telopi's own, which a customer who connected nothing has too: the test signal, what is worked
 * out from requests, the uptime checks and the alerts about them. The same list as in
 * optiop/gaas, services/internal/ingest/ingest.go, plus the alerts.
 */
const TEST_SERVICE = 'telopi-test-signal';
const OWN_METRICS =
  `{__name__=~".+", __name__!~"telopi_test_signal|traces_spanmetrics_.*|traces_service_graph_.*|traces_target_info|ALERTS|ALERTS_FOR_STATE",` +
  ` job!~"${TEST_SERVICE}|prometheus.scrape.sites"}`;
const OWN_LOGS = `{service_name=~".+", service_name!="${TEST_SERVICE}"}`;

/**
 * `settled`: there is data from before today. `new`: the first data came within a day.
 * `arrived`: there is data, but we could not tell since when. `nothing`: nothing was ever sent.
 * `unknown`: we could not tell.
 */
export type Stage = 'settled' | 'new' | 'arrived' | 'nothing' | 'unknown';

type Params = Record<string, string | number>;

async function request<T>(options: { url: string; params?: Params; data?: unknown }): Promise<T> {
  const res = await lastValueFrom(
    getBackendSrv().fetch<T>({
      method: options.data ? 'POST' : 'GET',
      showErrorAlert: false,
      showSuccessAlert: false,
      ...options,
    })
  );
  return res.data;
}

/** Whether a label has any value in a time range: answered from the index, so it stays cheap for a big customer. */
async function hasValues(uid: string, path: string, params: Params): Promise<boolean> {
  const body = await request<{ data?: unknown }>({
    url: `/api/datasources/uid/${encodeURIComponent(uid)}/resources/${path}`,
    params,
  });
  // Loki leaves `data` out when there is nothing.
  return Array.isArray(body?.data) && body.data.length > 0;
}

const hasMetrics = (uid: string, from: number, to: number) =>
  hasValues(uid, 'api/v1/label/__name__/values', {
    'match[]': OWN_METRICS,
    start: Math.floor(from / 1000),
    end: Math.floor(to / 1000),
    limit: 1,
  });

const hasLogs = (uid: string, from: number, to: number) =>
  hasValues(uid, 'label/service_name/values', { query: OWN_LOGS, start: from * 1e6, end: to * 1e6 });

async function hasRequests(uid: string, from: number, to: number): Promise<boolean> {
  const { A } = await runQueries(
    [
      {
        refId: 'A',
        datasource: { type: 'tempo', uid },
        queryType: 'traceql',
        query: `{ resource.service.name != "${TEST_SERVICE}" }`,
        limit: 1,
        tableType: 'traces',
      },
    ],
    from,
    to
  );
  if (!A) {
    throw new Error('no answer');
  }
  return A.some((s) => s.values.length > 0);
}

export async function readStage(now = Date.now()): Promise<Stage> {
  const checks: Array<{ older: Promise<boolean>; recent: Promise<boolean> }> = [];
  const add = (
    type: 'prometheus' | 'loki' | 'tempo',
    has: (uid: string, from: number, to: number) => Promise<boolean>,
    back: number
  ) => {
    const ds = findDataSource(type);
    if (ds) {
      checks.push({ older: has(ds.uid, now - back, now - NEW_FOR), recent: has(ds.uid, now - NEW_FOR, now) });
    }
  };
  add('prometheus', hasMetrics, LOOK_BACK);
  add('loki', hasLogs, LOOK_BACK);
  add('tempo', hasRequests, LOOK_BACK_REQUESTS);
  const [older, recent] = await Promise.all([
    Promise.allSettled(checks.map((c) => c.older)),
    Promise.allSettled(checks.map((c) => c.recent)),
  ]);
  const any = (rs: Array<PromiseSettledResult<boolean>>) => rs.some((r) => r.status === 'fulfilled' && r.value);
  const failed = (rs: Array<PromiseSettledResult<boolean>>) => rs.some((r) => r.status === 'rejected');
  if (any(older)) {
    return 'settled';
  }
  if (any(recent)) {
    return failed(older) ? 'arrived' : 'new';
  }
  return !checks.length || failed(older) || failed(recent) ? 'unknown' : 'nothing';
}

export interface Series {
  labels: Record<string, string>;
  values: unknown[];
}

interface Frame {
  schema?: { fields?: Array<{ type?: string; labels?: Record<string, string> }> };
  data?: { values?: unknown[][] };
}

type Results = Record<string, { error?: string; frames?: Frame[] } | undefined>;

/** Runs queries together. A query that failed is missing from the answer; the others still count. */
async function runQueries(
  queries: Array<Record<string, unknown> & { refId: string }>,
  from: number,
  to: number
): Promise<Record<string, Series[] | undefined>> {
  let results: Results | undefined;
  try {
    results = (
      await request<{ results?: Results }>({
        url: '/api/ds/query',
        data: { from: String(from), to: String(to), queries },
      })
    ).results;
  } catch (err) {
    // Grafana answers an error status when one query failed, with the others' results in it.
    results = (err as { data?: { results?: Results } } | undefined)?.data?.results;
  }
  const out: Record<string, Series[] | undefined> = {};
  for (const { refId } of queries) {
    const result = results?.[refId];
    if (!result || result.error) {
      continue;
    }
    out[refId] = (result.frames ?? []).flatMap((frame) => {
      const fields = frame.schema?.fields ?? [];
      const values = frame.data?.values ?? [];
      // The value is the last field: after the time, and for log lines and requests the only one we count.
      const numbers = fields.findIndex((f) => f.type === 'number');
      const at = numbers >= 0 ? numbers : fields.findIndex((f) => f.type === 'string');
      return at < 0 ? [] : [{ labels: fields[at].labels ?? {}, values: values[at] ?? [] }];
    });
  }
  return out;
}

export interface Problem {
  id: string;
  title: string;
  text: string;
  /** What Telopi AI is asked. */
  question: string;
  /** The dashboard that shows more, by its uid. */
  dashboard?: string;
  /** The app's log lines, as a query. */
  logs?: string;
}

export interface Fact {
  value: string;
  label: string;
}

export interface Site {
  url: string;
  up: boolean;
  seconds?: number;
}

export interface Findings {
  environment?: string;
  facts: Fact[];
  problems: Problem[];
  sites: Site[];
  /** What is sent: decides where "See more" leads. */
  runs: 'kubernetes' | 'machines' | 'other';
  /** False when one of the looks for broken things failed: then we do not say that nothing is broken. */
  complete: boolean;
}

const POD = 'cluster, namespace, pod, container';
const DISKS = '{fstype!~"tmpfs|overlay|squashfs|ramfs|9p|nfs.*|cifs|smb.*|fuse.*|virtiofs"}';

// What is broken now, as Telopi's alerts see it (optiop/telopi-dashboards, alerts/), without the
// 15 minutes an alert waits.
const PROBLEM_QUERIES = {
  // Kubernetes shows the reason only part of the time between two starts, so: seen in the last 10 minutes.
  crashing:
    `max by (${POD}) (kube_pod_container_status_restarts_total)` +
    ` and max by (${POD}) (max_over_time(kube_pod_container_status_waiting_reason{reason="CrashLoopBackOff"}[10m])) == 1`,
  noImage: `max by (${POD}) (kube_pod_container_status_waiting_reason{reason=~"ImagePullBackOff|ErrImagePull"}) == 1`,
  nodeDown: `max by (cluster, node) (kube_node_status_condition{condition="Ready", status="true"}) == 0`,
  diskFull: `100 * (1 - max by (cluster, instance, mountpoint) (node_filesystem_avail_bytes${DISKS} / node_filesystem_size_bytes${DISKS})) > 90`,
};

const QUERIES: Record<string, string> = {
  ...PROBLEM_QUERIES,
  nodes: 'count(count by (cluster, node) (kube_node_info))',
  pods: 'count(count by (cluster, namespace, pod) (kube_pod_info))',
  machines: 'count(count by (cluster, instance) (node_uname_info))',
  environments: 'count by (cluster) (kube_node_info or node_uname_info)',
  memory:
    '100 * sum(container_memory_working_set_bytes{container!=""}) / sum(kube_node_status_allocatable{resource="memory"})',
  machineMemory: '100 * (1 - sum(node_memory_MemAvailable_bytes) / sum(node_memory_MemTotal_bytes))',
};

const SITE_QUERIES: Record<string, string> = {
  sites: 'max by (instance) (probe_success)',
  siteSeconds: 'max by (instance) (probe_duration_seconds)',
};

const numberOf = (series?: Series[]): number | undefined => {
  const v = series?.[0]?.values.at(-1);
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
};

/** Asks what is true now, each query by its name. */
export const ask = (uid: string, queries: Record<string, string>, now: number) =>
  runQueries(
    Object.entries(queries).map(([refId, expr]) => ({
      refId,
      datasource: { type: 'prometheus', uid },
      expr,
      instant: true,
      range: false,
    })),
    now - 5 * 60 * 1000,
    now
  );

function toSites(answers: Record<string, Series[] | undefined>): Site[] {
  return (answers.sites ?? []).map((s) => ({
    url: s.labels.instance ?? '',
    up: s.values.at(-1) === 1,
    seconds: numberOf(answers.siteSeconds?.filter((d) => d.labels.instance === s.labels.instance)),
  }));
}

/** The websites Telopi checks for the customer: they need nothing connected. Undefined when we could not tell. */
export async function readSites(now = Date.now()): Promise<Site[] | undefined> {
  const ds = findDataSource('prometheus');
  if (!ds) {
    return [];
  }
  const answers = await ask(ds.uid, SITE_QUERIES, now);
  return answers.sites && toSites(answers);
}

const quote = (v: string) => JSON.stringify(v);
const count = (n: number, one: string, many: string): Fact => ({
  value: Math.round(n).toLocaleString('en'),
  label: Math.round(n) === 1 ? one : many,
});
const firstOf = (series: Series[], key: (s: Series) => string) => {
  const seen = new Set<string>();
  return series.filter((s) => !seen.has(key(s)) && seen.add(key(s)));
};

export async function readFindings(now = Date.now()): Promise<Findings> {
  const prometheus = findDataSource('prometheus');
  const loki = findDataSource('loki');
  const [m, l] = await Promise.all([
    prometheus ? ask(prometheus.uid, { ...QUERIES, ...SITE_QUERIES }, now) : {},
    loki
      ? runQueries(
          [
            {
              refId: 'lines',
              datasource: { type: 'loki', uid: loki.uid },
              expr: `sum(count_over_time(${OWN_LOGS}[1h]))`,
              queryType: 'instant',
            },
          ],
          now - 60 * 60 * 1000,
          now
        )
      : {},
  ]);
  const answers: Record<string, Series[] | undefined> = { ...m, ...l };
  if ((prometheus || loki) && !Object.keys(answers).length) {
    throw new Error('no answer');
  }
  const sites = toSites(answers);

  const problems: Problem[] = [];
  // One card for an app, however many copies of it crash.
  const app = (s: Series) => `${s.labels.cluster}/${s.labels.namespace}/${s.labels.container}`;
  // With more than one environment, each thing says which one it is in.
  const environments = (answers.environments ?? []).map((s) => s.labels.cluster).filter(Boolean);
  const inside = (s: Series) => (environments.length > 1 && s.labels.cluster ? ` in “${s.labels.cluster}”` : '');
  const where = (s: Series) => `the app “${s.labels.container}” in the namespace “${s.labels.namespace}”${inside(s)}`;
  for (const s of firstOf(answers.crashing ?? [], app)) {
    const restarts = numberOf([s]) ?? 0;
    problems.push({
      id: `crashing/${app(s)}`,
      title: `“${s.labels.container}”${inside(s)} keeps crashing`,
      text:
        restarts > 0
          ? `It was started again ${restarts === 1 ? 'once' : `${restarts} times`}.`
          : 'It stops soon after each start.',
      question: `Why does ${where(s)} keep crashing?`,
      dashboard: 'telopi-kubernetes-pods',
      logs: `{namespace=${quote(s.labels.namespace)}, pod=${quote(s.labels.pod)}, container=${quote(s.labels.container)}${inside(s) && `, cluster=${quote(s.labels.cluster)}`}}`,
    });
  }
  for (const s of firstOf(answers.noImage ?? [], app)) {
    problems.push({
      id: `image/${app(s)}`,
      title: `“${s.labels.container}”${inside(s)} cannot start`,
      text: 'Kubernetes cannot download its image. The name may be wrong, or a password is missing.',
      question: `Why can Kubernetes not download the image of ${where(s)}?`,
      dashboard: 'telopi-kubernetes-pods',
    });
  }
  for (const s of answers.nodeDown ?? []) {
    problems.push({
      id: `node/${s.labels.cluster}/${s.labels.node}`,
      title: `The node “${s.labels.node}”${inside(s)} is not ready`,
      text: 'Kubernetes starts nothing new on it.',
      question: `Why is the node “${s.labels.node}”${inside(s)} not ready?`,
      dashboard: 'telopi-kubernetes-nodes',
    });
  }
  for (const s of answers.diskFull ?? []) {
    problems.push({
      id: `disk/${s.labels.cluster}/${s.labels.instance}/${s.labels.mountpoint}`,
      title: `A disk of “${s.labels.instance}”${inside(s)} is almost full`,
      text: `“${s.labels.mountpoint}” is ${Math.floor(numberOf([s]) ?? 90)}% full.`,
      question: `Why is the disk “${s.labels.mountpoint}” of the server “${s.labels.instance}”${inside(s)} almost full?`,
      dashboard: 'telopi-node-exporter',
    });
  }
  for (const site of sites.filter((s) => !s.up)) {
    problems.push({
      id: `site/${site.url}`,
      title: `${site.url} is down`,
      text: 'It did not answer our last check.',
      question: `Since when is the website ${site.url} down?`,
      dashboard: 'gaas-uptime',
    });
  }

  const facts: Fact[] = [];
  const [nodes, pods, machines, lines] = ['nodes', 'pods', 'machines', 'lines'].map((k) => numberOf(answers[k]) ?? 0);
  if (nodes) {
    facts.push(count(nodes, 'node', 'nodes'));
  }
  if (pods) {
    facts.push(count(pods, 'pod', 'pods'));
  }
  // A cluster's nodes may report as servers too: not counted twice.
  if (machines && !nodes) {
    facts.push(count(machines, 'server', 'servers'));
  }
  const memory = nodes ? numberOf(answers.memory) : numberOf(answers.machineMemory);
  if (memory !== undefined) {
    facts.push({ value: `${Math.round(memory)}%`, label: 'of the memory used' });
  }
  if (lines) {
    facts.push(count(lines, 'log line in the last hour', 'log lines in the last hour'));
  }

  return {
    environment: environments.length === 1 ? environments[0] : undefined,
    facts,
    problems,
    sites,
    runs: nodes || pods ? 'kubernetes' : machines ? 'machines' : 'other',
    complete: Boolean(answers.sites) && Object.keys(PROBLEM_QUERIES).every((k) => answers[k]),
  };
}

/** The newest line an app wrote in the last hour, shortened. */
export async function readLastLine(logs: string, now = Date.now()): Promise<string | undefined> {
  const loki = findDataSource('loki');
  if (!loki) {
    return undefined;
  }
  const { line } = await runQueries(
    [
      {
        refId: 'line',
        datasource: { type: 'loki', uid: loki.uid },
        expr: logs,
        queryType: 'range',
        direction: 'backward',
        maxLines: 1,
      },
    ],
    now - 60 * 60 * 1000,
    now
  );
  const text = line?.[0]?.values[0];
  return typeof text === 'string' && text.trim() ? text.trim().slice(0, 300) : undefined;
}

/** Which of these dashboards this Grafana has, by uid, with their addresses. */
export async function readDashboards(uids: string[]): Promise<Record<string, string>> {
  const hits = await getBackendSrv().get<Array<{ uid: string; url: string }>>('/api/search', {
    type: 'dash-db',
    dashboardUIDs: uids,
  });
  return Object.fromEntries(hits.map((h) => [h.uid, h.url]));
}
