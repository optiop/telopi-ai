import { findDataSource } from '../../dataSources';
import { Series, ask } from '../Chat/start/data';

/** A system that sends now. */
export interface System {
  id: string;
  name: string;
  text: string;
}

const QUERIES = {
  clusters: 'count by (cluster) (kube_node_info)',
  machines: 'count by (cluster, instance) (node_uname_info)',
};

const byName = (a: System, b: System) => a.name.localeCompare(b.name);

/** The clusters and servers whose data arrives now, read with the person's own rights. */
export async function readConnected(now = Date.now()): Promise<System[]> {
  const ds = findDataSource('prometheus');
  if (!ds) {
    return [];
  }
  const { clusters, machines } = await ask(ds.uid, QUERIES, now);
  if (!clusters || !machines) {
    throw new Error('no answer');
  }
  const names = new Set(clusters.map((s) => s.labels.cluster));
  const nodes = (s: Series) => Number(s.values.at(-1)) || 0;
  return [
    ...clusters
      .map((s) => ({
        id: `cluster/${s.labels.cluster}`,
        name: s.labels.cluster || 'A cluster without a name',
        text: `Kubernetes cluster, ${nodes(s)} ${nodes(s) === 1 ? 'node' : 'nodes'}`,
      }))
      .sort(byName),
    // A cluster's nodes may report as servers too: not listed twice.
    ...machines
      .filter((s) => !names.has(s.labels.cluster))
      .map((s) => ({
        id: `machine/${s.labels.cluster}/${s.labels.instance}`,
        name: s.labels.instance || 'A server without a name',
        text: 'Linux server',
      }))
      .sort(byName),
  ];
}
