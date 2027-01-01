import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NEVER, of, throwError } from 'rxjs';
import { AlertsView } from './AlertsPage';

const fetch = jest.fn();
jest.mock('@grafana/runtime', () => ({
  getBackendSrv: () => ({ fetch }),
  PluginPage: ({ children }: { children: React.ReactNode }) => children,
}));

const NOW = Date.parse('2026-12-23T10:35:00Z');
const RUN = '11111111-1111-4111-8111-111111111111';
const BASE = '/a/optiop-telopi-app/alerts';

const alert = (over: object = {}) => ({
  fingerprint: 'ab12',
  name: 'Slow responses',
  status: 'firing',
  severity: 'critical',
  summary: 'checkout needs more than 2 seconds.',
  starts_at: '2026-12-23T10:09:00Z',
  ends_at: null,
  labels: { service: 'checkout' },
  not_investigated: '',
  finding: null,
  ...over,
});
const finding = (over: object = {}) => ({
  id: RUN,
  status: 'succeeded',
  confidence: 'high',
  cause: 'The pool is full.',
  created_at: '2026-12-23T10:10:00Z',
  finished_at: '2026-12-23T10:16:00Z',
  ...over,
});
const KEY = `ab12-${Date.parse('2026-12-23T10:09:00Z') / 1000}`;

/** What the plugin's backend answers: the list, and a finding by its id. */
function backend(alerts: object[], over: object = {}, full: object = {}) {
  fetch.mockImplementation(({ url }: { url: string }) =>
    of({
      data: url.endsWith('/alerts')
        ? {
            alerts,
            truncated: false,
            receiving: true,
            investigations: true,
            next_month: '2027-01-01T00:00:00Z',
            ...over,
          }
        : full,
    })
  );
}

async function show(path = '') {
  render(
    <MemoryRouter initialEntries={[BASE + path]}>
      <AlertsView />
    </MemoryRouter>
  );
  await act(async () => {});
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  fetch.mockReset();
});
afterEach(() => {
  // Whatever a test does, the page only ever reads: nothing here can take an AI unit.
  for (const [request] of fetch.mock.calls) {
    expect(request.method).toBe('GET');
    expect(request.url).toMatch(/\/resources\/(alerts|findings\/[0-9a-f-]+)$/);
  }
  jest.useRealTimers();
});

describe('the list', () => {
  it('shows what fires and what is over, each with what was found', async () => {
    backend([
      alert({ finding: finding() }),
      alert({ fingerprint: 'cd', name: 'Site down', status: 'resolved', ends_at: '2026-12-23T10:15:00Z' }),
    ]);
    await show();
    expect(screen.getByRole('region', { name: 'Firing now' })).toHaveTextContent('for 26 minutes');
    expect(screen.getByRole('region', { name: 'Firing now' })).toHaveTextContent('The pool is full.');
    expect(screen.getByRole('region', { name: 'Last 30 days' })).toHaveTextContent('for 6 minutes');
    expect(screen.getByRole('link', { name: /Slow responses/ })).toHaveAttribute('href', `${BASE}/${KEY}`);
  });

  it.each([
    [{ finding: finding({ confidence: 'none' }) }, 'Telopi AI looked and did not find the cause.'],
    [{ finding: finding({ status: 'running', cause: '' }) }, 'Telopi AI is still looking.'],
    [{ finding: finding({ status: 'failed', cause: '' }) }, 'Telopi AI could not finish.'],
    [{ finding: finding({ status: 'gone', cause: '' }) }, 'What Telopi AI found is no longer kept.'],
    [
      { not_investigated: 'recent', finding: finding() },
      'Not looked at: Telopi AI looked at an alert of the same rule in the 6 hours before.',
    ],
    [{ not_investigated: 'under_way', finding: finding() }, 'About another alert of the same rule: The pool is full.'],
    [
      { not_investigated: 'under_way', finding: finding({ confidence: 'none' }) },
      'Telopi AI looked at another alert of the same rule and did not find the cause.',
    ],
    [
      { not_investigated: 'under_way', finding: finding({ status: 'running', cause: '' }) },
      'Telopi AI is looking at another alert of the same rule, maybe about another service. This one is not looked at separately.',
    ],
    [
      { not_investigated: 'under_way', finding: finding({ status: 'failed', cause: '' }) },
      'Not looked at: Telopi AI was looking at another alert of the same rule and could not finish.',
    ],
    [
      { not_investigated: 'under_way', finding: finding({ status: 'gone', cause: '' }) },
      'Not looked at: what Telopi AI found about another alert of the same rule is no longer kept.',
    ],
    [{ not_investigated: 'under_way' }, 'Not looked at: somebody was asking Telopi AI about it.'],
    [{ not_investigated: 'ai_units' }, 'Not looked at: your AI units were used up.'],
    [{ not_investigated: 'daily_limit' }, 'Not looked at: there were too many alerts that day.'],
    [{ not_investigated: 'off' }, 'Not looked at: AI was off.'],
    [{}, 'Telopi AI has nothing about this alert.'],
  ])('says in one line %j', async (over, text) => {
    backend([alert(over)]);
    await show();
    expect(screen.getByText(text)).toBeVisible();
  });

  it('shows code and bold in a cause as such, not as Markdown', async () => {
    backend([alert({ finding: finding({ cause: '`checkout` ran out of **connections**.' }) })]);
    await show();
    expect(screen.getByText('checkout', { selector: 'code' })).toBeVisible();
    expect(screen.getByText('connections', { selector: 'strong' })).toBeVisible();
    expect(screen.getByRole('link', { name: /Slow responses/ })).toHaveTextContent('checkout ran out of connections.');
  });

  it('says once, not at each alert, that nobody looks', async () => {
    backend([alert({ not_investigated: 'off' })], { investigations: false });
    await show();
    expect(screen.getByText('Telopi AI does not look at your alerts')).toBeVisible();
    expect(screen.queryByText('Not looked at: AI was off.')).not.toBeInTheDocument();
  });

  it('says when it is not all, when it is empty, and when an empty list says nothing', async () => {
    backend([alert()], { truncated: true });
    await show();
    expect(screen.getByText(/Older ones are not shown/)).toBeVisible();
    backend([]);
    await show();
    expect(screen.getByText('No alerts in the last 30 days')).toBeVisible();
    backend([], { receiving: false });
    await show();
    expect(screen.getByText('This page is not ready yet')).toBeVisible();
  });

  it.each([
    [403, 'not-a-member', 'You cannot see this page'],
    [404, 'not-found', 'This page is not ready yet'],
    [503, 'assistant-not-configured', 'Not available'],
  ])('says why it shows nothing on %s %s, and does not ask again', async (status, reason, title) => {
    fetch.mockReturnValue(throwError(() => ({ status, data: { reason } })));
    await show();
    expect(screen.getByText(title)).toBeVisible();
    await act(async () => jest.advanceTimersByTime(300_000));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('can be tried again, and hides the alerts from who may no longer see them', async () => {
    fetch.mockReturnValue(throwError(() => ({ status: 502, data: { reason: 'assistant-failed' } })));
    await show();
    backend([alert()]);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    });
    expect(screen.getByText('Slow responses')).toBeVisible();
    fetch.mockReturnValue(throwError(() => ({ status: 502, data: {} })));
    await act(async () => jest.advanceTimersByTime(60_000));
    expect(screen.getByText('Slow responses')).toBeVisible();
    expect(screen.getByText('We could not update this page')).toBeVisible();
    fetch.mockReturnValue(throwError(() => ({ status: 403, data: { reason: 'not-a-member' } })));
    await act(async () => jest.advanceTimersByTime(60_000));
    expect(screen.queryByText('Slow responses')).not.toBeInTheDocument();
  });

  it('says to a screen reader that it loads', async () => {
    fetch.mockReturnValue(NEVER);
    await show();
    expect(screen.getByRole('status')).toHaveTextContent('Loading your alerts');
  });
});

describe('one alert', () => {
  it('shows the whole finding in plain words', async () => {
    backend(
      [alert({ finding: finding() })],
      {},
      finding({ answer: '## Root cause\nThe pool is full.\n\nConfidence: high\n\n## Evidence\n- `up` is 0' })
    );
    await show(`/${KEY}`);
    expect(screen.getByRole('heading', { level: 1, name: 'Slow responses' })).toBeVisible();
    expect(screen.getByText('Quite sure')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Likely cause' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'What it saw' })).toBeVisible();
    expect(screen.queryByText(/Confidence:/)).not.toBeInTheDocument();
    expect(screen.getByText('checkout')).toBeVisible();
    expect(screen.getByRole('link', { name: /See every step/ })).toHaveAttribute(
      'href',
      `https://telopi.com/app/investigations/${RUN}`
    );
    expect(screen.getByRole('link', { name: /Open the alert rule/ })).toHaveAttribute(
      'href',
      '/alerting/list?search=rule%3A%22Slow%20responses%22'
    );
  });

  it('never makes something to click or load of what an answer says', async () => {
    const answer =
      '## Root cause\n<img src=x onerror=alert(1)> [here](https://evil.example) ![x](https://evil.example/p.png)';
    backend([alert({ finding: finding() })], {}, finding({ answer }));
    await show(`/${KEY}`);
    expect(screen.getByText(/onerror=alert/)).toBeVisible();
    expect(document.querySelector('img')).toBeNull();
    expect(document.querySelector('a[href*="evil"]')).toBeNull();
  });

  it('changes by itself when Telopi AI is done', async () => {
    backend([alert({ finding: finding({ status: 'running', cause: '', finished_at: null }) })]);
    await show(`/${KEY}`);
    expect(screen.getByText('Telopi AI is still looking')).toBeVisible();
    backend([alert({ finding: finding() })], {}, finding({ answer: '## Root cause\nThe pool is full.' }));
    await act(async () => jest.advanceTimersByTime(30_000));
    expect(screen.getByText('The pool is full.')).toBeVisible();
  });

  it('leads from an alert it did not look at to the one of the same rule it did', async () => {
    const first = { fingerprint: 'cd', starts_at: '2026-12-23T08:00:00Z', finding: finding() };
    backend([alert({ not_investigated: 'recent', finding: finding() }), alert(first)]);
    await show(`/${KEY}`);
    expect(screen.getByText('Telopi AI did not look at this alert')).toBeVisible();
    expect(screen.getByText(/an alert of the same rule.*may be about another service/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'See what it found then' })).toHaveAttribute(
      'href',
      `${BASE}/cd-${Date.parse('2026-12-23T08:00:00Z') / 1000}`
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['this month', '2026-12-23T10:09:00Z', '2027-01-01T00:00:00Z', true],
    ['an earlier month', '2026-11-28T10:09:00Z', '2027-01-01T00:00:00Z', false],
    ['a trial, whose units do not come again', '2026-12-23T10:09:00Z', null, false],
  ])('says when new AI units come only where they do: %s', async (_, starts_at, next_month, says) => {
    backend([alert({ starts_at, not_investigated: 'ai_units' })], { next_month });
    await show(`/ab12-${Date.parse(starts_at) / 1000}`);
    expect(screen.getByText(/AI units were used up when it fired/)).toBeVisible();
    expect(screen.queryByText(/New ones come on 1 January/) !== null).toBe(says);
  });

  it('does not pass off what it found about another alert as its own', async () => {
    backend(
      [alert({ not_investigated: 'under_way', finding: finding() })],
      {},
      finding({ answer: 'The pool is full.' })
    );
    await show(`/${KEY}`);
    expect(screen.getByText('This is about another alert of the same rule')).toBeVisible();
    expect(screen.getByText('The pool is full.')).toBeVisible();
  });

  it.each([
    ['running', 'Telopi AI is looking at another alert of the same rule', /This one is not looked at separately/],
    ['failed', 'Telopi AI did not look at this alert', /could not finish.*ask about this one in Telopi/],
    ['gone', 'Telopi AI did not look at this alert', /What it found then is no longer kept/],
  ])('says that a run that is %s was for another alert of the same rule', async (status, title, text) => {
    backend([alert({ not_investigated: 'under_way', finding: finding({ status, cause: '' }) })]);
    await show(`/${KEY}`);
    expect(screen.getByText(title)).toBeVisible();
    expect(screen.getByText(text)).toHaveTextContent(/another service/);
  });

  it('shows code in the cause where there is no answer', async () => {
    backend([alert({ finding: finding() })], {}, finding({ cause: '`checkout` is full.', answer: '' }));
    await show(`/${KEY}`);
    expect(screen.getByText('checkout', { selector: 'code' })).toBeVisible();
  });

  it('says so to who may no longer see the finding', async () => {
    fetch.mockImplementation(({ url }: { url: string }) =>
      url.endsWith('/alerts')
        ? of({ data: { alerts: [alert({ finding: finding() })], receiving: true, investigations: true } })
        : throwError(() => ({ status: 403, data: { reason: 'not-a-member' } }))
    );
    await show(`/${KEY}`);
    expect(screen.getByText('You can no longer see this')).toBeVisible();
  });

  it('leads to the service on the dashboard and to a question, which it does not ask', async () => {
    backend([alert({ status: 'resolved', ends_at: '2026-12-23T10:15:00Z' })]);
    await show(`/${KEY}`);
    const link = (name: string) => new URL(screen.getByRole('link', { name }).getAttribute('href')!, 'http://x');
    const dashboard = link('Open checkout on the dashboard');
    expect(dashboard.pathname).toBe('/d/telopi-services');
    expect(Object.fromEntries(dashboard.searchParams)).toEqual({
      'var-service': 'checkout',
      from: String(Date.parse('2026-12-23T09:09:00Z')),
      to: String(Date.parse('2026-12-23T10:15:00Z')),
    });
    const chat = link('Ask Telopi AI about this alert');
    expect(chat.pathname).toBe('/a/optiop-telopi-app/chat');
    expect(chat.searchParams.get('q')).toBe(
      'Why did the alert "Slow responses" fire for checkout on 23 December, 10:09 UTC?'
    );
  });

  it('keeps every character of a name in both links, and the time after a long one', async () => {
    const service = 'a&b #1+2 %26';
    backend([alert({ name: 'CPU & memory'.padEnd(250, 'x'), labels: { service } })]);
    await show(`/${KEY}`);
    const query = (name: RegExp) =>
      new URL(screen.getByRole('link', { name }).getAttribute('href')!, 'http://x').searchParams;
    expect(query(/on the dashboard/).get('var-service')).toBe(service);
    expect(query(/on the dashboard/).get('to')).toBe('now');
    const q = query(/^Ask Telopi AI/).get('q')!;
    expect(q).toContain('"CPU & memory');
    expect(q).toContain(`for ${service}? It started on 23 December, 10:09 UTC.`);
    expect(q.length).toBeLessThanOrEqual(300);
  });

  it('offers no service where the alert is about a website', async () => {
    backend([alert({ labels: { site: 'shop.example.com' } })]);
    await show(`/${KEY}`);
    expect(screen.queryByRole('link', { name: /on the dashboard/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ask Telopi AI about this alert' })).toHaveAttribute(
      'href',
      expect.stringContaining('shop.example.com')
    );
  });

  it('says that asking again takes an AI unit', async () => {
    backend([alert({ finding: finding({ status: 'failed', cause: '' }) })]);
    await show(`/${KEY}`);
    expect(screen.getByText(/That takes one AI unit/)).toBeVisible();
  });

  it('says so when the finding or the alert is gone', async () => {
    fetch.mockImplementation(({ url }: { url: string }) =>
      url.endsWith('/alerts')
        ? of({ data: { alerts: [alert({ finding: finding() })], receiving: true, investigations: true } })
        : throwError(() => ({ status: 404, data: { reason: 'not-found' } }))
    );
    await show(`/${KEY}`);
    expect(screen.getByText('What Telopi AI found is no longer kept')).toBeVisible();
    await show('/ab12-1');
    expect(screen.getByText('This alert is no longer here')).toBeVisible();
    backend([alert()], { truncated: true });
    await show('/ab12-2');
    expect(screen.getByText(/more alerts than this page can show/)).toBeVisible();
  });
});
