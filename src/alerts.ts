import { lastValueFrom } from 'rxjs';
import { getBackendSrv } from '@grafana/runtime';

/**
 * This Grafana's alerts with what Telopi AI found about each, from Telopi's API through the
 * plugin's backend. Reading them starts no investigation, so it takes no AI units.
 */
const URL = '/api/plugins/optiop-telopi-app/resources';

const STATUSES = ['queued', 'running', 'succeeded', 'failed', 'gone'] as const;
const CONFIDENCES = ['high', 'medium', 'low', 'none'] as const;
const REASONS = ['off', 'recent', 'under_way', 'daily_limit', 'ai_units'] as const;

export type Confidence = (typeof CONFIDENCES)[number];

export interface Finding {
  id: string;
  /** `gone`: it was deleted 30 days after it finished. */
  status: (typeof STATUSES)[number];
  /** Undefined until it is done, and when its answer did not say. */
  confidence?: Confidence;
  cause: string;
  /** Only in one read by its id. */
  answer: string;
  startedAt: string;
  finishedAt: string;
}

export interface TenantAlert {
  /** Its place in the address: the fingerprint is the same each time the same alert fires. */
  key: string;
  name: string;
  firing: boolean;
  severity: string;
  summary: string;
  startsAt: string;
  endsAt: string;
  labels: Record<string, string>;
  /** Why nobody looked for its cause; with `recent` and `under_way`, `finding` is the other one. */
  notInvestigated?: (typeof REASONS)[number];
  finding?: Finding;
}

export interface TenantAlerts {
  /** Those firing first, then the newest first. */
  alerts: TenantAlert[];
  /** There are more than these. */
  truncated: boolean;
  /** Without it, an empty list says nothing. */
  receiving: boolean;
  investigations: boolean;
  /** When the next AI units come; empty when none do. */
  nextMonth: string;
}

/**
 * `not-a-member`: a visitor, an account made inside Grafana, or a member of another organization.
 * `gone`: that finding is no longer there or, for the list, the API is older than this page.
 * `not-set-up`: this Grafana has no Telopi. `failed`: anything else, worth trying again.
 */
export type AlertsProblem = 'not-a-member' | 'gone' | 'not-set-up' | 'failed';

export function problemOf(err: unknown): AlertsProblem {
  const { status, data } = (err ?? {}) as { status?: unknown; data?: { reason?: unknown } };
  if (status === 403 && data?.reason === 'not-a-member') {
    return 'not-a-member';
  }
  if (status === 404 && data?.reason === 'not-found') {
    return 'gone';
  }
  return status === 503 && data?.reason === 'assistant-not-configured' ? 'not-set-up' : 'failed';
}

async function get(path: string): Promise<Record<string, unknown>> {
  const res = await lastValueFrom(
    getBackendSrv().fetch<unknown>({ url: URL + path, method: 'GET', showErrorAlert: false, showSuccessAlert: false })
  );
  return res.data && typeof res.data === 'object' ? (res.data as Record<string, unknown>) : {};
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined => list.find((x) => x === v);

function toFinding(v: unknown): Finding | undefined {
  const f = (v ?? {}) as Record<string, unknown>;
  const status = oneOf(STATUSES, f.status);
  if (!status || !str(f.id)) {
    return undefined;
  }
  return {
    id: str(f.id),
    status,
    confidence: oneOf(CONFIDENCES, f.confidence),
    cause: str(f.cause),
    answer: str(f.answer),
    startedAt: str(f.created_at),
    finishedAt: str(f.finished_at),
  };
}

export async function listAlerts(): Promise<TenantAlerts> {
  const body = await get('/alerts');
  if (!Array.isArray(body.alerts)) {
    throw new Error('not a list of alerts');
  }
  return {
    alerts: body.alerts.map((a: Record<string, unknown>) => ({
      key: `${str(a.fingerprint)}-${Math.floor(Date.parse(str(a.starts_at)) / 1000)}`,
      name: str(a.name) || 'Alert without a name',
      firing: a.status === 'firing',
      severity: str(a.severity),
      summary: str(a.summary),
      startsAt: str(a.starts_at),
      endsAt: str(a.ends_at),
      labels: (a.labels ?? {}) as Record<string, string>,
      notInvestigated: oneOf(REASONS, a.not_investigated),
      finding: toFinding(a.finding),
    })),
    truncated: body.truncated === true,
    receiving: body.receiving === true,
    investigations: body.investigations === true,
    nextMonth: str(body.next_month),
  };
}

export async function readFinding(id: string): Promise<Finding> {
  const finding = toFinding(await get(`/findings/${encodeURIComponent(id)}`));
  if (!finding) {
    throw new Error('not a finding');
  }
  return finding;
}

/** Whether Telopi AI is looking at it now. */
export const underWay = (f?: Finding) => f?.status === 'queued' || f?.status === 'running';
