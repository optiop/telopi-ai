import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NEVER, of, throwError } from 'rxjs';
import { ChatView } from '../ChatView';
import { FIRST_LOOK, LOOK_AGAIN_EVERY, LOOK_EVERY } from './useStart';
import { SILENT_AFTER, STILL_LOOKING } from './StartContent';
import { NEW_FOR } from './data';

const user = { id: 7, orgId: 1, orgRole: 'Admin', isGrafanaAdmin: false };
let types = ['prometheus', 'loki', 'tempo'];
const get = jest.fn();
const fetch = jest.fn();
jest.mock('@grafana/runtime', () => ({
  config: {
    apps: {},
    get bootData() {
      return { user };
    },
  },
  getBackendSrv: () => ({ fetch, get }),
  getAppEvents: () => ({ publish: jest.fn() }),
  getDataSourceSrv: () => ({
    getList: ({ type }: { type: string }) => (types.includes(type) ? [{ uid: `ds-${type}`, type }] : []),
  }),
}));

type Row = [labels: Record<string, string>, value: number | string];
/** What the pretend Grafana holds. A key of `answers` is a query's refId; 'fail' fails that query. */
let older: Record<string, boolean | 'fail'>;
let recent: Record<string, boolean | 'fail'>;
let answers: Record<string, Row[] | 'fail'>;
let sources: unknown;
let asked: string[];
let hang: boolean;
/** No query about what runs there is answered. */
let broken: boolean;

const frame = ([labels, value]: Row) => ({
  schema: { fields: [{ type: 'time' }, { type: typeof value === 'number' ? 'number' : 'string', labels }] },
  data: { values: [[1], [value]] },
});
const fails = () => throwError(() => ({ status: 500, data: {} }));

function serve(o: { url: string; params?: Record<string, number>; data?: Record<string, unknown> }) {
  const now = Date.now();
  const isOlder = (to: number) => to <= now - NEW_FOR + 5000;
  if (o.url.includes('/ask')) {
    asked.push(String(o.data?.question));
    return of({ status: 200, data: { text: 'Because of the payment service.', suggestions: [] } });
  }
  if (o.url.endsWith('/connections')) {
    return sources ? of({ data: { connections: sources } }) : throwError(() => ({ status: 404, data: {} }));
  }
  if (o.url.includes('/resources/')) {
    if (hang) {
      return NEVER;
    }
    const metrics = o.url.includes('__name__');
    if (!metrics && !o.url.includes('service_name')) {
      return throwError(() => ({ status: 404, data: { reason: 'no-history' } }));
    }
    const has = (isOlder(metrics ? o.params!.end * 1000 : o.params!.end / 1e6) ? older : recent)[
      metrics ? 'metrics' : 'logs'
    ];
    return has === 'fail' ? fails() : of({ data: { data: has ? ['x'] : undefined } });
  }
  if (o.url === '/api/ds/query') {
    const { queries, to } = o.data as { to: string; queries: Array<{ refId: string; queryType?: string }> };
    if (queries[0].queryType === 'traceql') {
      const has = (isOlder(Number(to)) ? older : recent).requests;
      return has === 'fail' ? fails() : of({ data: { results: { A: { frames: has ? [frame([{}, 'id'])] : [] } } } });
    }
    if (broken) {
      return fails();
    }
    const results = Object.fromEntries(
      queries.map(({ refId }) => {
        const a = answers[refId] ?? [];
        return [refId, a === 'fail' ? { error: 'too many', frames: [] } : { frames: a.map(frame) }];
      })
    );
    // As Grafana does: one failed query makes the whole answer an error, with the others in it.
    return queries.some(({ refId }) => answers[refId] === 'fail')
      ? throwError(() => ({ status: 400, data: { results } }))
      : of({ data: { results } });
  }
  return throwError(() => ({ status: 404, data: { reason: 'no-history' } }));
}

const pass = (ms = 0) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
const open = async () => {
  render(<ChatView />);
  await pass();
};
const title = (name: string | RegExp) => screen.queryByRole('heading', { name });
const examples = () => screen.queryByRole('group', { name: 'Example questions' });
const box = () => screen.getByLabelText('Ask Telopi AI');

const CRASH: Row = [{ cluster: 'production', namespace: 'shop', pod: 'checkout-1', container: 'checkout' }, 6];
const CLUSTER: typeof answers = {
  nodes: [[{}, 1]],
  pods: [[{}, 12]],
  environments: [[{ cluster: 'production' }, 1]],
  memory: [[{}, 34.2]],
  lines: [[{}, 3480]],
};

beforeEach(() => {
  jest.useFakeTimers();
  window.localStorage.clear();
  Object.assign(user, { orgRole: 'Admin', isGrafanaAdmin: false });
  types = ['prometheus', 'loki', 'tempo'];
  older = {};
  recent = {};
  answers = {};
  sources = undefined;
  asked = [];
  hang = false;
  broken = false;
  fetch.mockReset().mockImplementation(serve);
  get.mockReset().mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe('a Grafana with data', () => {
  it('shows the normal chat, and never looks again', async () => {
    older = { metrics: true };
    await open();
    expect(examples()).toBeVisible();
    expect(title(/first answer/)).not.toBeInTheDocument();
    cleanup();
    fetch.mockClear();
    await open();
    await pass(LOOK_EVERY * 3);
    expect(examples()).toBeVisible();
    expect(fetch.mock.calls.filter(([o]) => /resources\/(api|label)|ds\/query/.test(o.url))).toEqual([]);
  });

  it.each(['logs', 'requests'])('that has only %s counts too', async (kind) => {
    older = { [kind]: true };
    await open();
    expect(examples()).toBeVisible();
  });

  it('is not called new when we could not look for older data', async () => {
    older = { metrics: 'fail' };
    recent = { metrics: true };
    await open();
    expect(examples()).toBeVisible();
    expect(title(/data is here/)).not.toBeInTheDocument();
  });
});

describe('a Grafana we cannot read', () => {
  it('shows the normal chat without a message', async () => {
    recent = { metrics: 'fail' };
    await open();
    expect(examples()).toBeVisible();
    expect(screen.queryByText(/could not look/)).not.toBeInTheDocument();
  });

  it('shows the normal chat when it has no data sources', async () => {
    types = [];
    await open();
    expect(examples()).toBeVisible();
  });

  it('does not keep anybody waiting when the look takes long', async () => {
    hang = true;
    await open();
    expect(examples()).toBeNull();
    await pass(FIRST_LOOK);
    expect(examples()).toBeVisible();
  });
});

describe('nothing connected', () => {
  it('says how to start, under the question box', async () => {
    await open();
    expect(title('How can I help you today?')).toBeInTheDocument();
    expect(title('Get your first answer in a minute')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Add your website/ })).toHaveAttribute(
      'href',
      'https://telopi.com/app/uptime'
    );
    const steps = screen.getByRole('link', { name: /Show me how.*A Kubernetes cluster/ });
    expect(steps).toHaveAttribute('href', '/a/optiop-telopi-app/connect/kubernetes');
    expect(steps).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: /Open the demo/ })).toHaveAttribute('href', 'https://play.telopi.com/');
    expect(examples()).toBeNull();
  });

  it('shows the websites Telopi already checks', async () => {
    answers = {
      sites: [
        [{ instance: 'www.example.com' }, 1],
        [{ instance: 'shop.example.com' }, 0],
      ],
      siteSeconds: [[{ instance: 'www.example.com' }, 0.42]],
    };
    await open();
    expect(screen.getByText('www.example.com is up.')).toBeInTheDocument();
    expect(screen.getByText(/It answered in 0.4 seconds/)).toBeInTheDocument();
    expect(screen.getByText('shop.example.com is down.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Add your website/ })).not.toBeInTheDocument();
  });

  it('does not ask for a website when it cannot tell which ones are checked', async () => {
    answers = { sites: 'fail' };
    await open();
    expect(title('Now look inside your systems')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Add your website/ })).not.toBeInTheDocument();
  });

  it.each(['Editor', 'Viewer'])('tells an %s who connects the first system', async (orgRole) => {
    Object.assign(user, { orgRole });
    await open();
    expect(title('Nothing sends to this Grafana yet')).toBeInTheDocument();
    expect(screen.getByText(/An owner or admin of your organization/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Show me how/ })).not.toBeInTheDocument();
  });

  it('keeps the start content when AI is off, under the note about it', async () => {
    sources = [{ id: 'grafana', name: 'Grafana', description: '', status: 'ai-off', access: 'read', tools: [] }];
    await open();
    expect(screen.getByText('AI is off for your organization')).toBeInTheDocument();
    expect(title('Get your first answer in a minute')).toBeInTheDocument();
  });

  it('answers a question, and comes back with a new chat', async () => {
    await open();
    fireEvent.change(box(), { target: { value: 'What is Telopi?' } });
    fireEvent.keyDown(box(), { key: 'Enter' });
    await pass();
    expect(screen.getByText('Because of the payment service.')).toBeInTheDocument();
    expect(title(/first answer/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    await pass();
    expect(title('Get your first answer in a minute')).toBeInTheDocument();
  });
});

describe('a tab in the background', () => {
  const hidden = jest.spyOn(document, 'hidden', 'get');
  afterAll(() => hidden.mockRestore());

  it('asks nothing until it is shown, and hides nothing for long', async () => {
    hidden.mockReturnValue(true);
    await open();
    await pass(FIRST_LOOK);
    expect(examples()).toBeVisible();
    expect(fetch.mock.calls.filter(([o]) => o.url.includes('/api/v1/'))).toEqual([]);
    hidden.mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    await pass();
    expect(title('Get your first answer in a minute')).toBeInTheDocument();
  });
});

describe('waiting for the first data', () => {
  const steps = async () => {
    await open();
    fireEvent.click(screen.getByRole('link', { name: /Show me how.*A Kubernetes cluster/ }));
    await pass();
  };

  it('waits, also after the page is opened again, and changes by itself', async () => {
    await steps();
    expect(title('Waiting for your cluster')).toBeInTheDocument();
    cleanup();
    await open();
    expect(title('Waiting for your cluster')).toBeInTheDocument();
    fireEvent.change(box(), { target: { value: 'half a quest' } });
    recent = { metrics: true };
    answers = CLUSTER;
    await pass(LOOK_EVERY);
    expect(title('Your data is here, and we found nothing broken')).toBeInTheDocument();
    // What somebody was typing stays.
    expect(box()).toHaveValue('half a quest');
  });

  it('names the usual reasons when nothing arrives', async () => {
    await steps();
    await pass(SILENT_AFTER + LOOK_EVERY);
    expect(title('Nothing has arrived from your cluster yet')).toBeInTheDocument();
    expect(screen.getByText(/You opened the steps 15 minutes ago/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ask us for help/ })).toHaveAttribute(
      'href',
      'https://telopi.com/app/tickets/new'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Connect something else' }));
    expect(title('Get your first answer in a minute')).toBeInTheDocument();
  });

  it('does not say that nothing arrived when something did, of an age we cannot tell', async () => {
    await steps();
    older = { requests: 'fail' };
    recent = { metrics: true };
    answers = CLUSTER;
    await pass(SILENT_AFTER + LOOK_EVERY);
    expect(title(/Nothing has arrived/)).not.toBeInTheDocument();
    expect(title(/Your data is here/)).toBeInTheDocument();
  });

  it('does not say that nothing arrived when it could not look', async () => {
    await steps();
    recent = { metrics: 'fail' };
    await pass(SILENT_AFTER + LOOK_EVERY);
    expect(title('Waiting for your cluster')).toBeInTheDocument();
  });

  it('says when it cannot look, and goes on', async () => {
    await steps();
    recent = { metrics: 'fail' };
    await pass(LOOK_EVERY);
    expect(screen.getByRole('status')).toHaveTextContent('We could not look for new data just now');
    expect(title('Waiting for your cluster')).toBeInTheDocument();
    recent = {};
    await pass(LOOK_EVERY);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('the first data', () => {
  beforeEach(() => {
    recent = { metrics: true };
    answers = { ...CLUSTER };
  });

  it('says what is broken, with the last line the app wrote', async () => {
    answers.crashing = [CRASH, [{ ...CRASH[0], pod: 'checkout-2' }, 4]];
    answers.line = [[{}, 'ERROR checkout: could not reach <b>the payment service</b>']];
    await open();
    expect(title('Your data is here, and one thing is broken')).toBeInTheDocument();
    expect(screen.getByText('Telopi found this just now in “production”.')).toBeInTheDocument();
    expect(title('“checkout” keeps crashing')).toBeInTheDocument();
    expect(screen.getByText(/It was started again 6 times/)).toBeInTheDocument();
    expect(screen.getByText('ERROR checkout: could not reach <b>the payment service</b>')).toBeInTheDocument();
    const logs = decodeURIComponent(screen.getByRole('link', { name: 'Read its logs' }).getAttribute('href')!);
    expect(logs).toContain('ds-loki');
    expect(logs).toContain('checkout-1');
    fireEvent.click(screen.getByRole('button', { name: 'Ask Telopi AI why' }));
    await pass();
    expect(asked).toEqual(['Why does the app “checkout” in the namespace “shop” keep crashing?']);
    expect(screen.getByRole('log')).toBeInTheDocument();
  });

  it('shows three problems and counts the rest', async () => {
    answers.crashing = [CRASH];
    answers.noImage = [[{ cluster: 'production', namespace: 'shop', pod: 'p', container: 'cart' }, 1]];
    answers.nodeDown = [[{ cluster: 'production', node: 'node-1' }, 0]];
    answers.diskFull = [[{ cluster: 'production', instance: 'db-1', mountpoint: '/var' }, 94.7]];
    answers.sites = [[{ instance: 'www.example.com' }, 0]];
    await open();
    expect(title('Your data is here, and 5 things are broken')).toBeInTheDocument();
    expect(title('“cart” cannot start')).toBeInTheDocument();
    expect(title('The node “node-1” is not ready')).toBeInTheDocument();
    expect(screen.getByText('And 2 more.')).toBeInTheDocument();
  });

  it('says that data is there when the look at it failed, and nothing more', async () => {
    broken = true;
    await open();
    expect(title('Your first data is here')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('We could not look for new data just now');
    broken = false;
    await pass(LOOK_AGAIN_EVERY);
    expect(title('Your data is here, and we found nothing broken')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('does not call an older finding new when the next look fails', async () => {
    answers.crashing = [CRASH];
    await open();
    expect(screen.getByText(/^Telopi found this just now/)).toBeInTheDocument();
    broken = true;
    await pass(LOOK_AGAIN_EVERY);
    expect(title('“checkout” keeps crashing')).toBeInTheDocument();
    expect(screen.queryByText(/^Telopi found this just now/)).not.toBeInTheDocument();
    expect(screen.getByText(/^This is what Telopi found/)).toBeInTheDocument();
  });

  it('is over a day after the first data, also when older data cannot be looked for', async () => {
    older = { metrics: 'fail' };
    window.localStorage.setItem('telopi-ai.start.1.7', JSON.stringify({ arrivedAt: Date.now() - 25 * 60 * 60 * 1000 }));
    await open();
    expect(examples()).toBeVisible();
    expect(title(/data is here/)).not.toBeInTheDocument();
  });

  it.each([
    [CLUSTER, 'apps that keep crashing, nodes that are not ready and full disks.'],
    [{ machines: [[{}, 2]] as Row[] }, 'full disks.'],
    [
      { machines: [[{}, 2]] as Row[], sites: [[{ instance: 'www.example.com' }, 1]] as Row[] },
      'full disks and websites that are down.',
    ],
  ])('names only what it could look for', async (data, things) => {
    answers = data;
    await open();
    expect(screen.getByText(new RegExp(`We looked for ${things}$`))).toBeInTheDocument();
  });

  it('keeps two environments apart', async () => {
    answers.environments = [
      [{ cluster: 'R&D' }, 1],
      [{ cluster: 'staging' }, 1],
    ];
    answers.crashing = [
      [{ ...CRASH[0], cluster: 'R&D' }, CRASH[1]],
      [{ ...CRASH[0], cluster: 'staging' }, 2],
    ];
    await open();
    expect(title('“checkout” in “R&D” keeps crashing')).toBeInTheDocument();
    expect(title('“checkout” in “staging” keeps crashing')).toBeInTheDocument();
    const [first] = screen.getAllByRole('link', { name: 'Read its logs' });
    const panes = new URL(first.getAttribute('href')!, 'http://x').searchParams.get('panes')!;
    expect(JSON.parse(panes).a.queries[0].expr).toBe(
      '{namespace="shop", pod="checkout-1", container="checkout", cluster="R&D"}'
    );
  });

  it('offers no question when AI is off', async () => {
    answers.crashing = [CRASH];
    sources = [{ id: 'grafana', name: 'Grafana', description: '', status: 'ai-off', access: 'read', tools: [] }];
    await open();
    expect(title('“checkout” keeps crashing')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ask Telopi AI why' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Read its logs' })).toBeInTheDocument();
  });

  it('says how it runs when nothing is broken', async () => {
    get.mockResolvedValue([{ uid: 'telopi-kubernetes-clusters', url: '/d/telopi-kubernetes-clusters/clusters' }]);
    await open();
    expect(title('Your data is here, and we found nothing broken')).toBeInTheDocument();
    const facts = screen.getAllByRole('definition').map((d) => d.textContent);
    expect(facts).toEqual(['1', '12', '34%', '3,480']);
    expect(screen.getByRole('link', { name: /See the whole cluster/ })).toHaveAttribute(
      'href',
      expect.stringContaining('/d/telopi-kubernetes-clusters')
    );
  });

  it('does not say that nothing is broken when a look failed', async () => {
    answers.crashing = 'fail';
    await open();
    expect(title('Your data is here')).toBeInTheDocument();
    expect(screen.queryByText(/We looked for/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('definition')).toHaveLength(4);
  });

  it('says that it is still looking, but not for ever', async () => {
    recent = { logs: true };
    answers = { lines: [[{}, 1]] };
    await open();
    expect(title('Your first data is here')).toBeInTheDocument();
    expect(screen.getByText(/Telopi is looking at what runs there/)).toBeInTheDocument();
    expect(screen.getByText('log line in the last hour')).toBeInTheDocument();
    await pass(STILL_LOOKING + 60_000);
    expect(screen.getByText('This is what Telopi found so far.')).toBeInTheDocument();
  });

  it('offers a member no settings', async () => {
    Object.assign(user, { orgRole: 'Editor' });
    await open();
    expect(title('Your data is here, and we found nothing broken')).toBeInTheDocument();
    for (const name of [/Choose who gets told/, /Connect another system/, /Invite a colleague/]) {
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
    }
  });

  it('goes away for good with "Hide this"', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Hide this' }));
    expect(examples()).toBeVisible();
    cleanup();
    await open();
    expect(within(examples()!).getAllByRole('button').length).toBeGreaterThan(0);
  });
});
