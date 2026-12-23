import { lastValueFrom } from 'rxjs';
import { getBackendSrv } from '@grafana/runtime';
import { MAX_QUESTION, MAX_TEXT, Suggestion, toSuggestions } from './pages/Chat/assistant';

/**
 * A person's own earlier conversations and what Telopi AI may look at, from Telopi's API
 * through the plugin's backend. Everything here is optional: a Grafana without Telopi's
 * API, or with the history switched off, has none, and the chat works without it.
 */
const URL = '/api/plugins/optiop-telopi-app/resources';

/** The API lists this many conversations, and opens this many questions of one. */
export const MAX_CHATS = 100;
export const MAX_MESSAGES = 200;

export interface Conversation {
  id: string;
  title: string;
  questions: number;
  lastAt: string;
}

export interface Conversations {
  list: Conversation[];
  /** How many days a message is kept; undefined when the API did not say. */
  days?: number;
}

export interface EarlierQuestion {
  id: string;
  question: string;
  text: string;
  suggestions: Suggestion[];
  askedAt: string;
}

export type SourceStatus = 'on' | 'ai-off' | 'unavailable';

export interface Source {
  id: string;
  name: string;
  description: string;
  status: SourceStatus;
  readOnly: boolean;
  does: string[];
}

/**
 * Why a call gave nothing. `none`: no history for this person here (switched off, a visitor,
 * an account made inside Grafana, or no Telopi). `gone`: that conversation is no longer there.
 * `not-set-up`: this Grafana has no Telopi AI. `failed`: anything else, worth trying again.
 */
export type Problem = 'none' | 'gone' | 'not-set-up' | 'failed';

export class HistoryError extends Error {
  constructor(readonly problem: Problem) {
    super(problem);
  }
}

function problemOf(err: unknown): Problem {
  const { status, data } = (err ?? {}) as { status?: unknown; data?: { reason?: unknown } };
  if (status === 404) {
    return data?.reason === 'no-history' ? 'none' : data?.reason === 'not-found' ? 'gone' : 'failed';
  }
  return status === 503 && data?.reason === 'assistant-not-configured' ? 'not-set-up' : 'failed';
}

async function call(method: 'GET' | 'DELETE', path: string): Promise<Record<string, unknown>> {
  try {
    const res = await lastValueFrom(
      getBackendSrv().fetch<unknown>({ url: URL + path, method, showErrorAlert: false, showSuccessAlert: false })
    );
    return res.data && typeof res.data === 'object' ? (res.data as Record<string, unknown>) : {};
  } catch (err) {
    throw new HistoryError(problemOf(err));
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const list = (v: unknown): Array<Record<string, unknown>> =>
  Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [];

/** The person's conversations, the one asked in last first. */
export async function listConversations(): Promise<Conversations> {
  const body = await call('GET', '/chats');
  if (!Array.isArray(body.chats)) {
    throw new HistoryError('failed');
  }
  return {
    list: list(body.chats).map((c) => ({
      id: str(c.id),
      title: str(c.title),
      questions: Number(c.messages) || 0,
      lastAt: str(c.last_at),
    })),
    days: typeof body.days === 'number' && body.days > 0 ? body.days : undefined,
  };
}

/** One conversation's questions and answers, oldest first. */
export async function openConversation(id: string): Promise<EarlierQuestion[]> {
  const messages = list((await call('GET', `/chats/${encodeURIComponent(id)}`)).messages);
  if (!messages.length) {
    throw new HistoryError('gone');
  }
  return messages.map((m) => ({
    id: str(m.id),
    question: str(m.question).slice(0, MAX_QUESTION),
    text: str(m.text).slice(0, MAX_TEXT),
    suggestions: toSuggestions(m.suggestions),
    askedAt: str(m.asked_at),
  }));
}

export function deleteConversation(id: string): Promise<void> {
  return remove(`/chats/${encodeURIComponent(id)}`);
}

export function deleteAllConversations(): Promise<void> {
  return remove('/chats');
}

/**
 * Where there is no history any more there is nothing left to delete: Telopi drops a
 * person's messages when they leave the organization, and all of them when it is switched off.
 */
async function remove(path: string): Promise<void> {
  try {
    await call('DELETE', path);
  } catch (err) {
    if (!(err instanceof HistoryError && (err.problem === 'none' || err.problem === 'gone'))) {
      throw err;
    }
  }
}

const STATUSES: SourceStatus[] = ['on', 'ai-off', 'unavailable'];

/** What Telopi AI may look at in this Grafana, in the API's own words. An API from before this page has none: `gone`. */
export async function listSources(): Promise<Source[]> {
  const sources = list((await call('GET', '/connections')).connections)
    .filter((c) => STATUSES.includes(c.status as SourceStatus))
    .map((c) => ({
      id: str(c.id),
      name: str(c.name),
      description: str(c.description),
      status: c.status as SourceStatus,
      readOnly: c.access === 'read',
      does: Array.isArray(c.does) ? c.does.filter((d): d is string => typeof d === 'string') : [],
    }));
  if (!sources.length) {
    throw new HistoryError('failed');
  }
  return sources;
}
