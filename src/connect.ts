import { lastValueFrom } from 'rxjs';
import { getBackendSrv } from '@grafana/runtime';

/**
 * What the page Connect shows, from Telopi's API through the plugin's backend. No answer has a
 * password, and nothing here changes a key: `makeLink` gives the address of a page at Telopi
 * where the person confirms it (ADR-0101 in optiop/gaas).
 */
const URL = '/api/plugins/optiop-telopi-app/resources/connect';

/** A place that can send, by the API's id. */
export interface Platform {
  id: string;
  guideUrl?: string;
}

export interface Integration {
  id: string;
  name: string;
  category: string;
  description: string;
  arrives: boolean;
  /** False when Telopi could not look just now. */
  checked: boolean;
  /** Set up by Telopi, at Telopi: nothing to add to Alloy. */
  atTelopi: boolean;
  alloy: string;
  settings: Array<{ name: string; description: string; example: string }>;
  env: Array<{ name: string; description: string }>;
  dashboard?: string;
  alerts: boolean;
}

export interface Key {
  id: string;
  name: string;
  username: string;
  status: 'active' | 'replaced' | 'disabled';
  /** False for about a minute after a change. */
  applied: boolean;
  createdAt: string;
  byStaff: boolean;
}

export interface Keys {
  /** False where this Grafana has one login instead of keys. */
  supported: boolean;
  limit: number;
  items: Key[];
}

export interface LinkRequest {
  action: 'key_create' | 'key_replace' | 'key_disable' | 'key_enable' | 'key_delete';
  key?: string;
  name?: string;
  platform?: string;
  environment?: string;
}

/**
 * Why a call gave nothing. `off`: Connect is not switched on here. `not-a-member`: this login is
 * nobody in the organization at Telopi. `gone`: that key is no longer there. `not-valid`: Telopi
 * does not take this name. `too-often`: asked too many times. `failed`: worth trying again.
 */
export type ConnectProblem = 'off' | 'not-a-member' | 'gone' | 'not-valid' | 'too-often' | 'failed';

export class ConnectError extends Error {
  constructor(readonly problem: ConnectProblem) {
    super(problem);
  }
}

const PROBLEMS: Record<string, ConnectProblem> = {
  'connect-off': 'off',
  'not-a-member': 'not-a-member',
  gone: 'gone',
  'not-valid': 'not-valid',
  'rate-limited': 'too-often',
};

export function problemOf(err: unknown): ConnectProblem {
  return err instanceof ConnectError ? err.problem : 'failed';
}

type Json = Record<string, unknown>;

async function call(path: string, data?: LinkRequest): Promise<Json> {
  try {
    const res = await lastValueFrom(
      getBackendSrv().fetch<Json>({
        url: `${URL}/${path}`,
        method: data ? 'POST' : 'GET',
        data,
        showErrorAlert: false,
        showSuccessAlert: false,
      })
    );
    return res.data ?? {};
  } catch (err) {
    const reason = (err as { data?: { reason?: unknown } } | undefined)?.data?.reason;
    throw new ConnectError((typeof reason === 'string' && PROBLEMS[reason]) || 'failed');
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

function listOf(body: Json, field: string): Json[] {
  if (!Array.isArray(body[field])) {
    throw new ConnectError('failed');
  }
  return list(body[field]);
}

/** The places whose steps Telopi has: a platform that is only planned has none. */
export async function listPlatforms(): Promise<Platform[]> {
  return listOf(await call('platforms'), 'platforms')
    .filter((p) => p.status !== 'soon' && list(p.steps).length > 0)
    .map((p) => ({ id: str(p.id), guideUrl: /^https:\/\//.test(str(p.guide_url)) ? str(p.guide_url) : undefined }));
}

export async function listIntegrations(): Promise<Integration[]> {
  return listOf(await call('integrations'), 'integrations').map((i) => ({
    id: str(i.id),
    name: str(i.name),
    category: str(i.category),
    description: str(i.description),
    arrives: i.state === 'receiving' || i.state === 'alerts_on',
    checked: i.checked === true,
    atTelopi: i.install !== 'alloy',
    alloy: str(i.alloy),
    settings: list(i.settings).map((s) => ({
      name: str(s.name),
      description: str(s.description),
      example: str(s.example),
    })),
    env: list(i.env).map((e) => ({ name: str(e.name), description: str(e.description) })),
    dashboard: str(list(i.dashboards)[0]?.uid) || undefined,
    alerts: Boolean(str(i.alert_set)),
  }));
}

export async function listKeys(): Promise<Keys> {
  const body = await call('keys');
  return {
    supported: body.supported === true,
    limit: Number(body.limit) || 0,
    items: listOf(body, 'items').map((k) => ({
      id: str(k.id),
      name: str(k.name),
      username: str(k.username),
      status: k.status === 'disabled' || k.status === 'replaced' ? k.status : 'active',
      applied: k.applied !== false,
      createdAt: str(k.created_at),
      byStaff: k.disabled_by_staff === true,
    })),
  };
}

/** The address of the page at Telopi that asks the person to confirm. The plugin's backend checks that it is Telopi's. */
export async function makeLink(request: LinkRequest): Promise<string> {
  const url = str((await call('links', request)).url);
  if (!url.startsWith('https://')) {
    throw new ConnectError('failed');
  }
  return url;
}

/** What is wrong with a key's name, as Telopi checks it; empty when nothing is. */
export function keyNameError(name: string): string {
  if (!name.trim()) {
    return 'Give it a name, for example web-1.';
  }
  if (name.trim().length > 40) {
    return 'Use at most 40 characters.';
  }
  return /^[A-Za-z0-9 ._()-]+$/.test(name) ? '' : 'Use only letters, digits, spaces and . _ - ( ).';
}

/** A cluster's name is also the name its data carries, so it is stricter. */
export function clusterNameError(name: string): string {
  return /^[a-z][a-z0-9-]{0,39}$/.test(name)
    ? ''
    : 'Use at most 40 small letters, digits and hyphens, and start with a letter.';
}
