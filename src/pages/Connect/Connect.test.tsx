import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { of, throwError } from 'rxjs';
import { ConnectPage } from './ConnectPage';
import { LOOK_EVERY } from './AddSystem';
import { CHECK_EVERY } from './Integrations';
import { ASK_EVERY } from './Keys';

const user = { id: 7, orgId: 1, orgRole: 'Admin', isGrafanaAdmin: false };
const fetch = jest.fn();
jest.mock('@grafana/runtime', () => ({
  config: {
    get bootData() {
      return { user };
    },
  },
  getBackendSrv: () => ({ fetch }),
  getDataSourceSrv: () => ({ getList: ({ type }: { type: string }) => [{ uid: `ds-${type}`, type }] }),
  PluginPage: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const LINK = 'https://telopi.com/app/confirm/' + 'a'.repeat(43);
const steps = [{ title: 'Run', text: '', language: 'bash', code: 'echo SECRET-LOOKING-CODE' }];
const platforms = [
  { id: 'kubernetes', status: 'ready', guide_url: 'https://example.com/k', steps },
  { id: 'linux', status: 'ready', guide_url: 'javascript:alert(1)', steps },
  { id: 'docker', status: 'ready', guide_url: '', steps },
  { id: 'windows', status: 'soon', guide_url: '', steps: [] },
];
const key = (id: string, name: string, more = {}) => ({
  id,
  name,
  username: `c-example-${id}`,
  status: 'active',
  applied: true,
  created_at: '2026-12-12T10:00:00Z',
  disabled_by_staff: false,
  ...more,
});
const integration = (id: string, name: string, category: string, more = {}) => ({
  id,
  name,
  category,
  description: `About ${name}`,
  state: 'not_set_up',
  checked: true,
  install: 'alloy',
  alloy: 'user = "${USERNAME}"\ncluster = "${ENVIRONMENT}"',
  settings: [{ name: 'ENVIRONMENT', description: 'Its environment.', example: 'production' }],
  env: [{ name: `${id.toUpperCase()}_DSN`, description: 'How Alloy reaches it' }],
  dashboards: [{ uid: `telopi-${id}`, title: name, url: '' }],
  alert_set: id,
  ...more,
});

let api: Record<string, unknown>;
let clusters: Array<[string, number]>;
let machines: Array<[string, string]>;
let asked: Array<{ url: string; method: string; data?: unknown }>;

function serve(o: { url: string; method: string; data?: { queries?: unknown } }) {
  if (o.url === '/api/ds/query') {
    const frame = (labels: object, value: number) => ({
      schema: { fields: [{ type: 'time' }, { type: 'number', labels }] },
      data: { values: [[1], [value]] },
    });
    return of({
      data: {
        results: {
          clusters: { frames: clusters.map(([cluster, n]) => frame({ cluster }, n)) },
          machines: { frames: machines.map(([cluster, instance]) => frame({ cluster, instance }, 1)) },
        },
      },
    });
  }
  asked.push(o);
  const answer = api[o.url.split('/connect/')[1]];
  return answer && !(answer as { reason?: string }).reason
    ? of({ data: answer })
    : throwError(() => ({ status: 404, data: answer ?? { reason: 'failed' } }));
}

const pass = (ms = 1) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
async function show(path = '') {
  render(
    <MemoryRouter initialEntries={[`/a/optiop-telopi-app/connect${path}`]}>
      <Routes>
        <Route path="/a/optiop-telopi-app/connect/*" element={<ConnectPage />} />
      </Routes>
    </MemoryRouter>
  );
  // What a page shows after its first answer may read something itself.
  await pass();
  await pass();
}
const click = async (name: string | RegExp) => {
  await act(async () => void fireEvent.click(screen.getByRole('button', { name })));
  await pass();
};
const type = (value: string) => fireEvent.change(screen.getByRole('textbox', { name: /^Name/ }), { target: { value } });
const links = () => asked.filter((a) => a.method === 'POST').map((a) => a.data);
const tab = () => ({ opener: window as unknown, location: { replace: jest.fn() }, close: jest.fn() });
let opened: ReturnType<typeof tab>;

beforeEach(() => {
  jest.useFakeTimers();
  user.orgRole = 'Admin';
  clusters = [];
  machines = [];
  asked = [];
  api = {
    platforms: { platforms },
    integrations: {
      keys: true,
      integrations: [
        integration('kubernetes', 'Kubernetes', 'infrastructure', { state: 'alerts_on' }),
        integration('postgresql', 'PostgreSQL', 'database'),
        integration('nginx', 'Nginx', 'web_server', { checked: false }),
        integration('website', 'Website', 'website', { install: 'telopi' }),
        integration('uptime', 'Uptime', 'website', { install: 'telopi', state: 'receiving' }),
        integration('github', 'GitHub', 'deploys', { install: 'telopi' }),
      ],
    },
    keys: {
      supported: true,
      limit: 5,
      items: [key('aaaaaa', 'web-1'), key('bbbbbb', 'old-server', { status: 'disabled' })],
    },
    links: { url: LINK },
  };
  fetch.mockReset().mockImplementation(serve);
  opened = tab();
  window.open = jest.fn(() => opened as unknown as Window);
});
afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

describe('Add a system', () => {
  it('shows the places Telopi has steps for, and what sends now', async () => {
    clusters = [['production', 3]];
    machines = [
      ['production', 'node-1'],
      ['office', 'web-1'],
    ];
    await show();
    expect(screen.getAllByRole('link', { name: /Show me how/ }).map((a) => a.getAttribute('href'))).toEqual([
      '/a/optiop-telopi-app/connect/linux',
      '/a/optiop-telopi-app/connect/kubernetes',
      '/a/optiop-telopi-app/connect/docker',
    ]);
    const list = screen.getByRole('heading', { name: 'Connected' }).parentElement!;
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(list).toHaveTextContent('productionKubernetes cluster, 3 nodes Data arrives');
    expect(list).not.toHaveTextContent('node-1');
  });

  it('makes the key at Telopi, not here', async () => {
    await show('/linux');
    const make = screen.getByRole('button', { name: 'Make the key at Telopi' });
    expect(make).toBeDisabled();
    type('web$1');
    expect(make).toBeDisabled();
    type(' web-1 ');
    expect(links()).toEqual([]);
    await click('Make the key at Telopi');
    expect(links()).toEqual([{ action: 'key_create', name: 'web-1', platform: 'linux', environment: undefined }]);
    expect(window.open).toHaveBeenCalledWith('', '_blank');
    expect(opened.opener).toBeNull();
    expect(opened.location.replace).toHaveBeenCalledWith(LINK);
    // The commands stand on the page at Telopi, and an address that is no web page is no link.
    expect(document.body).not.toHaveTextContent('SECRET-LOOKING-CODE');
    expect(screen.queryByRole('link', { name: 'The full guide' })).not.toBeInTheDocument();
  });

  it('gives a cluster the name its data carries', async () => {
    await show('/kubernetes');
    type('My Cluster');
    expect(screen.getByRole('button', { name: 'Make the key at Telopi' })).toBeDisabled();
    type('staging');
    await click('Make the key at Telopi');
    expect(links()).toEqual([
      { action: 'key_create', name: 'staging', platform: 'kubernetes', environment: 'staging' },
    ]);
  });

  it('says when something new arrives, and not for what was there before', async () => {
    machines = [['office', 'db-1']];
    await show('/linux');
    type('web-1');
    expect(screen.getByText('Nothing new has arrived yet')).toBeVisible();
    machines.push(['office', 'ip-10-0-0-7']);
    await pass(LOOK_EVERY);
    expect(screen.getByText('Data arrives from ip-10-0-0-7')).toBeVisible();
  });

  it('does not take a cluster of the same name for the new one', async () => {
    clusters = [['production', 3]];
    await show('/kubernetes');
    expect(screen.getByText('production already sends data. Nothing new has arrived yet')).toBeVisible();
    expect(screen.queryByText(/^Data arrives/)).not.toBeInTheDocument();
  });

  it('closes the tab and says so when there is no link', async () => {
    api.links = { reason: 'rate-limited' };
    await show('/linux');
    type('web-1');
    await click('Make the key at Telopi');
    expect(opened.close).toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('That was too many times');
  });

  it('gives the link where the browser opens no tab', async () => {
    window.open = jest.fn(() => null);
    await show('/linux');
    type('web-1');
    await click('Make the key at Telopi');
    expect(screen.getByRole('link', { name: /Open the page at Telopi/ })).toHaveAttribute('href', LINK);
  });

  it.each(['Editor', 'Viewer'])('offers a %s no button', async (role) => {
    user.orgRole = role;
    await show('/linux');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText(/Only owners and admins can make a key/)).toBeVisible();
  });

  it('sends an address it does not know to the list', async () => {
    await show('/constructor');
    expect(screen.getByRole('heading', { level: 1, name: 'Connect' })).toBeVisible();
  });
});

describe('Ingest keys', () => {
  const row = (name: string) => screen.getByText(name).closest('li')!;
  const buttons = (name: string) =>
    within(row(name))
      .queryAllByRole('button')
      .map((b) => b.textContent);

  it('offers for each key what can be done with it', async () => {
    (api.keys as { items: unknown[] }).items.push(
      key('cccccc', 'replaced', { status: 'replaced' }),
      key('dddddd', 'staff', { status: 'disabled', disabled_by_staff: true })
    );
    await show('/keys');
    expect(row('web-1')).toHaveTextContent('Made 12 December 2026');
    expect(buttons('web-1')).toEqual(['Replace', 'Switch off']);
    expect(buttons('old-server')).toEqual(['Switch on', 'Delete']);
    expect(buttons('replaced')).toEqual(['Switch off']);
    expect(buttons('staff')).toEqual(['Delete']);
  });

  it('tells two keys of one name apart, by the username the page at Telopi shows', async () => {
    (api.keys as { items: unknown[] }).items = [key('aaaaaa', 'web-1', { status: 'replaced' }), key('bbbbbb', 'web-1')];
    await show('/keys');
    const [old, next] = screen.getAllByText('web-1').map((name) => name.closest('li')!);
    expect(old).toHaveTextContent('Username c-example-aaaaaa. Made 12 December 2026. Replaced');
    expect(next).toHaveTextContent('Username c-example-bbbbbb. Made 12 December 2026');
    fireEvent.click(within(old).getByRole('button', { name: /Switch off/ }));
    await pass();
    expect(links()).toEqual([{ action: 'key_disable', key: 'aaaaaa' }]);
  });

  it.each([
    ['Replace web-1', { action: 'key_replace', key: 'aaaaaa' }],
    ['Switch off web-1', { action: 'key_disable', key: 'aaaaaa' }],
    ['Switch on old-server', { action: 'key_enable', key: 'bbbbbb' }],
    ['Delete old-server', { action: 'key_delete', key: 'bbbbbb' }],
  ])('%s asks for a link and changes nothing itself', async (name, request) => {
    await show('/keys');
    await click(name);
    expect(links()).toEqual([request]);
    expect(opened.location.replace).toHaveBeenCalledWith(LINK);
    expect(asked.every((a) => a.method === 'GET' || a.url.endsWith('/connect/links'))).toBe(true);
  });

  it('shows the new key when the person comes back, and asks again until it works everywhere', async () => {
    await show('/keys');
    await click('Make a key');
    type('web-2');
    await click('Make the key at Telopi');
    expect(links()).toEqual([{ action: 'key_create', name: 'web-2' }]);
    const keys = api.keys as { items: unknown[] };
    keys.items = [...keys.items, key('eeeeee', 'web-2', { applied: false })];
    fireEvent.focus(window);
    await pass();
    expect(row('web-2')).toHaveTextContent('Being changed');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    within(row('web-2'))
      .getAllByRole('button')
      .forEach((b) => expect(b).toBeDisabled());
    keys.items = [...keys.items.slice(0, -1), key('eeeeee', 'web-2')];
    await pass(ASK_EVERY);
    expect(row('web-2')).toHaveTextContent('On');
    const before = asked.length;
    await pass(ASK_EVERY * 5);
    expect(asked).toHaveLength(before);
  });

  it('lets nobody but an admin change a key', async () => {
    user.orgRole = 'Editor';
    await show('/keys');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('Only owners and admins can change keys')).toBeVisible();
    expect(screen.getByText('web-1')).toBeVisible();
  });

  it('says why there can be no more keys', async () => {
    (api.keys as { limit: number }).limit = 2;
    await show('/keys');
    expect(screen.getByText(/You have 2 keys, and there can be no more/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Make a key' })).not.toBeInTheDocument();
    // To replace a key is to make one more.
    expect(buttons('web-1')).toEqual(['Switch off']);
  });
});

describe('Integrations', () => {
  it('groups them, and opens Telopi for what is set up there', async () => {
    await show('/integrations');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Connected',
      'Databases and queues',
      'Web servers and programs',
      'Set up at telopi.com',
    ]);
    expect(screen.getByRole('link', { name: /Kubernetes/ })).toHaveAttribute(
      'href',
      '/a/optiop-telopi-app/connect/kubernetes'
    );
    expect(screen.getByRole('link', { name: /Nginx/ })).toHaveTextContent('Could not check');
    for (const name of [/Website and uptime/, /GitHub, GitLab and Argo CD/]) {
      const link = screen.getByRole('link', { name });
      expect(link).toHaveAttribute('href', 'https://telopi.com/app/integrations');
      expect(link).toHaveAttribute('target', '_blank');
    }
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'postg' } });
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Databases and queues']);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nothing like it' } });
    expect(screen.getByText('Nothing is called “nothing like it”.')).toBeVisible();
  });

  it('shows how to add one, with the key’s username and no password, and changes when data arrives', async () => {
    await show('/integrations/postgresql');
    expect(screen.getByText('Nothing arrives yet')).toBeVisible();
    expect(screen.getByLabelText('Code for Alloy')).toHaveTextContent('user = "c-example-aaaaaa"');
    expect(screen.getByText('POSTGRESQL_DSN')).toBeVisible();
    expect(screen.getByRole('link', { name: 'The guide for PostgreSQL' })).toHaveAttribute(
      'href',
      'https://telopi.com/app/integrations/postgresql'
    );
    // Where the code goes is the guide's to say: Kafka's needs an Alloy of its own.
    expect(document.body).not.toHaveTextContent(/restart|Alloy’s configuration/i);
    expect(screen.getByRole('link', { name: 'Open the dashboard' })).toHaveAttribute('href', '/d/telopi-postgresql');
    await click('Make a key at Telopi');
    expect(links()).toEqual([{ action: 'key_create', name: 'PostgreSQL' }]);
    (api.integrations as { integrations: Array<{ state: string }> }).integrations[1].state = 'receiving';
    await pass(CHECK_EVERY);
    expect(screen.getByText('Data arrives')).toBeVisible();
  });
});

it('says so when the keys cannot be read, and tries again', async () => {
  const keys = api.keys;
  api.keys = { reason: 'failed' };
  await show('/integrations/postgresql');
  expect(screen.getByText(/We could not read your keys/)).toBeVisible();
  expect(screen.queryByText(/once you have a key/)).not.toBeInTheDocument();
  api.keys = keys;
  await click('Try again');
  expect(screen.getByText('It sends with your key web-1.')).toBeVisible();
});

describe('when Connect cannot be used', () => {
  it.each([
    ['connect-off', 'This page is not ready yet'],
    ['not-a-member', 'Only members of your organization can use this page'],
  ])('%s: says so, asks no more and offers no change', async (reason, title) => {
    api = { platforms: { reason }, integrations: { reason }, keys: { reason } };
    for (const path of ['', '/linux', '/keys', '/integrations', '/integrations/postgresql']) {
      await show(path);
      expect(screen.getByText(title)).toBeVisible();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      const before = asked.length;
      await pass(CHECK_EVERY * 3);
      expect(asked).toHaveLength(before);
      cleanup();
    }
  });

  it('can be tried again after a failure', async () => {
    api.keys = { reason: 'failed' };
    await show('/keys');
    api.keys = { supported: true, limit: 5, items: [] };
    await click('Try again');
    expect(screen.getByText('There is no key yet.')).toBeVisible();
  });
});
