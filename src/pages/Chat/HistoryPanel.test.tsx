import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ChatView } from './ChatView';

const get = jest.fn();
const publish = jest.fn();
let handle: (method: string, path: string, data?: unknown) => unknown;
const calls: string[] = [];
jest.mock('@grafana/runtime', () => ({
  ...jest.requireActual('@grafana/runtime'),
  config: { bootData: { user: { orgRole: 'Viewer', isGrafanaAdmin: false } }, apps: {} },
  getBackendSrv: () => ({
    get,
    fetch: ({ url, method, data }: { url: string; method: string; data?: unknown }) => {
      const path = url.replace('/api/plugins/optiop-telopi-app/resources', '');
      calls.push(`${method} ${path}`);
      const out = handle(method, path, data);
      return out instanceof Observable ? out : of({ status: 200, data: out });
    },
  }),
  getDataSourceSrv: () => ({ getList: ({ type }: { type: string }) => [{ uid: `ds-${type}`, type }] }),
  getAppEvents: () => ({ publish }),
}));
// Grafana's Drawer measures and moves; only what is in it matters here.
jest.mock('@grafana/ui', () => ({
  ...jest.requireActual('@grafana/ui'),
  Drawer: ({ title, subtitle, children, onClose }: Record<string, React.ReactNode> & { onClose: () => void }) => (
    <div role="dialog" aria-label={String(title)}>
      <p>{subtitle}</p>
      <button onClick={onClose}>Close panel</button>
      {children}
    </div>
  ),
}));

const fail = (status: number, reason: string) => throwError(() => ({ status, data: { reason } }));
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

/** Telopi's API as the plugin's backend passes it on, with what is kept in it. */
let kept: Array<{ id: string; title: string; messages: number; last_at: string }>;
let days: number | undefined;
let status: string;
let messages: unknown[];
function server(method: string, path: string): unknown {
  if (path === '/connections') {
    return { connections: [{ id: 'grafana', name: 'Grafana', description: 'd', status, access: 'read', does: ['x'] }] };
  }
  if (path === '/chats') {
    if (method === 'DELETE') {
      kept = [];
    }
    return { chats: kept, days };
  }
  if (path.startsWith('/chats/')) {
    const id = path.slice(7);
    if (method === 'DELETE') {
      kept = kept.filter((c) => c.id !== id);
      return {};
    }
    return kept.some((c) => c.id === id) ? { messages } : fail(404, 'not-found');
  }
  return { text: 'A new answer.', suggestions: [], chat: A };
}

/** An answer that comes when the test says so. */
function later() {
  const waiting: Array<() => void> = [];
  return {
    reply: (data: unknown, status = 200) =>
      new Observable((o) => {
        waiting.push(() => {
          if (status >= 400) {
            o.error({ status, data });
            return;
          }
          o.next({ status, data });
          o.complete();
        });
      }),
    come: async () => {
      await act(async () => waiting.shift()?.());
      await settle();
    },
  };
}

async function settle() {
  await act(async () => {});
  await act(async () => {});
}
async function click(name: string | RegExp, index = 0) {
  await act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name })[index]);
  });
  await settle();
}
async function open() {
  render(<ChatView />);
  await settle();
  await click('History');
}
async function ask(q: string) {
  const input = screen.getByLabelText('Ask Telopi AI');
  fireEvent.change(input, { target: { value: q } });
  await act(async () => {
    fireEvent.keyDown(input, { key: 'Enter' });
  });
  await settle();
}
const panel = () => within(screen.getByRole('dialog', { name: 'Your conversations' }));
const noPanel = () => expect(screen.queryByRole('dialog', { name: 'Your conversations' })).not.toBeInTheDocument();

beforeEach(() => {
  calls.length = 0;
  publish.mockReset();
  get.mockReset().mockResolvedValue([]);
  handle = server;
  days = 30;
  status = 'on';
  kept = [
    { id: A, title: 'Why was the checkout slow?', messages: 2, last_at: new Date().toISOString() },
    { id: B, title: 'Is my website up?', messages: 1, last_at: '2025-12-18T10:00:00Z' },
  ];
  messages = [
    {
      id: '1',
      question: 'Why was the checkout slow?',
      text: 'The payment service was slow.',
      asked_at: '2025-12-18T10:00:00Z',
      suggestions: [
        { title: 'Your alerts', why: 'See them.', to: { kind: 'route', path: '/alerting/list' } },
        { title: 'Bad', why: '', to: { kind: 'route', path: 'https://evil.example' } },
      ],
    },
    { id: '2', question: 'Did an alert fire?', text: 'Yes, one.', asked_at: '2025-12-18T10:04:00Z', suggestions: [] },
  ];
});
afterEach(cleanup);

describe('Earlier conversations', () => {
  it('lists them from the button, and says how long they are kept', async () => {
    await open();
    expect(panel().getByText('Only you can see them in Telopi. Messages are deleted after 30 days.')).toBeVisible();
    const rows = panel().getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent(/Why was the checkout slow\?2 questions · today, \d\d:\d\d/);
    expect(rows[1]).toHaveTextContent('Is my website up?1 question · 18 December 2025');
  });

  it('does not state a number of days it was not told', async () => {
    days = undefined;
    await open();
    expect(panel().getByText('Only you can see them in Telopi.')).toBeVisible();
  });

  it('opens one with its times and links, and goes on asking in it', async () => {
    await open();
    await click(/^Why was the checkout slow/);
    noPanel();
    const log = within(screen.getByRole('log'));
    expect(log.getByText('The payment service was slow.')).toBeVisible();
    expect(log.getByText('Did an alert fire?')).toBeVisible();
    expect(log.getAllByText(/^18 December 2025, \d\d:\d\d$/)).toHaveLength(2);
    expect(log.getAllByRole('link')).toHaveLength(1);
    // An earlier answer is shown as it was: no new search for dashboards.
    expect(get).not.toHaveBeenCalled();
    expect(screen.getByText(/does not remember earlier questions/)).toBeVisible();

    const sent: unknown[] = [];
    handle = (method, path, data) => {
      if (path === '/ask') {
        sent.push(data);
      }
      return server(method, path);
    };
    await ask('And now?');
    expect(sent).toEqual([{ question: 'And now?', chat: A }]);
    expect(log.getByText('A new answer.')).toBeVisible();

    await click('History');
    expect(panel().getAllByRole('listitem')[0]).toHaveTextContent('open now');
  });

  it('asks before deleting one, and keeps it on Cancel', async () => {
    await open();
    await click('Delete “Is my website up?”');
    noPanel();
    expect(
      screen.getByText('“Is my website up?” and its answers will be deleted. You cannot undo this.')
    ).toBeVisible();
    await click('Cancel');
    expect(panel().getAllByRole('listitem')).toHaveLength(2);
    expect(calls.filter((c) => c.startsWith('DELETE'))).toEqual([]);

    await click('Delete “Is my website up?”');
    await click('Delete');
    expect(calls).toContain(`DELETE /chats/${B}`);
    expect(panel().getByText('Conversation deleted')).toBeVisible();
    expect(panel().getAllByRole('listitem')).toHaveLength(1);
  });

  it('empties the chat when the open one is deleted', async () => {
    await open();
    await click(/^Why was the checkout slow/);
    await click('History');
    await click('Delete “Why was the checkout slow?”');
    await click('Delete');
    noPanel();
    expect(screen.getByText('How can I help you today?')).toBeVisible();
    expect(publish.mock.calls[0][0].payload).toEqual(['Conversation deleted']);
  });

  it('deletes all of them, after asking', async () => {
    await open();
    await click('Delete all conversations');
    expect(screen.getByText('Delete all your conversations?')).toBeVisible();
    await click('Delete all');
    expect(calls).toContain('DELETE /chats');
    await click('History');
    expect(panel().getByText('No conversations yet')).toBeVisible();
    expect(panel().queryByText('Delete all conversations')).not.toBeInTheDocument();
  });

  it('says so when it could not delete, and keeps the list', async () => {
    handle = (method, path) => (method === 'DELETE' ? fail(502, 'assistant-failed') : server(method, path));
    await open();
    await click('Delete “Is my website up?”');
    await click('Delete');
    expect(panel().getByText('We could not delete it')).toBeVisible();
    expect(panel().getAllByRole('listitem')).toHaveLength(2);
  });

  it('deletes an answer again that was on its way while its conversation was deleted', async () => {
    let answer: (() => void) | undefined;
    handle = (method, path) =>
      path === '/ask'
        ? new Observable((o) => {
            answer = () => {
              o.next({ status: 200, data: { text: 'Late.', suggestions: [], chat: A } });
              o.complete();
            };
          })
        : server(method, path);
    await open();
    await click(/^Why was the checkout slow/);
    await ask('And now?');
    await click('History');
    await click('Delete “Why was the checkout slow?”');
    await click('Delete');
    calls.length = 0;
    await act(async () => answer?.());
    await settle();
    expect(calls).toEqual([`DELETE /chats/${A}`]);
    expect(screen.queryByText('Late.')).not.toBeInTheDocument();
  });

  /** Asks in a new chat, and presses "Delete all" while neither has come back. */
  async function deleteAllWhileAsking(deleteStatus = 200) {
    const answer = later();
    const removal = later();
    handle = (method, path) => {
      if (path === '/ask') {
        return answer.reply({ text: 'Late.', suggestions: [], chat: B });
      }
      return method === 'DELETE' && path === '/chats' ? removal.reply({}, deleteStatus) : server(method, path);
    };
    render(<ChatView />);
    await settle();
    await ask('And now?');
    await click('History');
    await click('Delete all conversations');
    await click('Delete all');
    calls.length = 0;
    return { answer, removal };
  }

  it('deletes an answer that comes while all are being deleted, once that is done, and says when it fails', async () => {
    const { answer, removal } = await deleteAllWhileAsking();
    const before = handle;
    handle = (method, path) => (path.startsWith('/chats/') ? fail(502, 'assistant-failed') : before(method, path));
    await answer.come();
    expect(calls).toEqual([]);
    await removal.come();
    expect(calls).toEqual([`DELETE /chats/${B}`]);
    expect(publish.mock.calls.map(([event]) => event.payload[0])).toContain('We could not delete it');
    expect(screen.getByText('How can I help you today?')).toBeVisible();
  });

  it('keeps an answer when the deletion failed', async () => {
    const { answer, removal } = await deleteAllWhileAsking(502);
    await answer.come();
    await removal.come();
    expect(calls).toEqual([]);
    expect(panel().getByText('We could not delete it')).toBeVisible();
    expect(screen.getByText('Late.')).toBeInTheDocument();
  });

  it('deletes a late answer also when the person left the page and came back, but not a newer one', async () => {
    const answer = later();
    handle = (method, path) =>
      path === '/ask' ? answer.reply({ text: 'Late.', suggestions: [], chat: B }) : server(method, path);
    render(<ChatView />);
    await settle();
    await ask('And now?');
    cleanup();
    await open();
    await click('Delete all conversations');
    await click('Delete all');
    calls.length = 0;
    await answer.come();
    expect(calls).toEqual([`DELETE /chats/${B}`]);
    calls.length = 0;
    await ask('A new question');
    await answer.come();
    expect(screen.getByText('Late.')).toBeVisible();
    expect(calls).toEqual(['POST /ask']);
  });

  it('empties the chat when its first answer comes while its conversation is being deleted', async () => {
    const answer = later();
    const removal = later();
    handle = (method, path) => {
      if (path === '/ask') {
        return answer.reply({ text: 'Late.', suggestions: [], chat: B });
      }
      return method === 'DELETE' ? removal.reply({}) : server(method, path);
    };
    render(<ChatView />);
    await settle();
    await ask('And now?');
    await click('History');
    await click('Delete “Is my website up?”');
    await click('Delete');
    await answer.come();
    await removal.come();
    expect(screen.queryByText('Late.')).not.toBeInTheDocument();
    expect(screen.getByText('How can I help you today?')).toBeVisible();
  });

  it('shows the button after an answer was kept, when the list could not be loaded before', async () => {
    handle = (method, path) => (path === '/chats' ? fail(502, 'assistant-failed') : server(method, path));
    render(<ChatView />);
    await settle();
    expect(screen.queryByRole('button', { name: 'History' })).not.toBeInTheDocument();
    handle = server;
    await ask('Is it up?');
    expect(screen.getByRole('button', { name: 'History' })).toBeVisible();
  });

  it('puts the focus back on the button when the panel closes', async () => {
    await open();
    await click('Close panel');
    await act(() => new Promise((done) => setTimeout(done)));
    expect(screen.getByRole('button', { name: 'History' })).toHaveFocus();
  });

  it('keeps the question up while it is deleting, as Cancel could not stop it', async () => {
    let remove: (() => void) | undefined;
    handle = (method, path) =>
      method === 'DELETE'
        ? new Observable((o) => {
            remove = () => {
              o.next({ status: 200, data: {} });
              o.complete();
            };
          })
        : server(method, path);
    await open();
    await click('Delete “Is my website up?”');
    await click('Delete');
    await click('Cancel');
    expect(screen.getByText('Delete this conversation?')).toBeVisible();
    await act(async () => remove?.());
    await settle();
    expect(screen.queryByText('Delete this conversation?')).not.toBeInTheDocument();
    expect(panel().getByText('Conversation deleted')).toBeVisible();
  });

  it('does not promise to keep questions while AI is off', async () => {
    status = 'ai-off';
    kept = [];
    await open();
    expect(panel().getByText('No conversations yet')).toBeVisible();
    expect(panel().queryByText(/You will find it here later/)).not.toBeInTheDocument();
  });

  it('says when a conversation is gone, or could not be opened', async () => {
    await open();
    kept = [];
    await click(/^Is my website up\?\s*1 question/);
    expect(screen.getByText('This conversation is no longer here')).toBeVisible();
    await click('New chat', 1);
    expect(screen.getByText('How can I help you today?')).toBeVisible();
  });

  it.each(['open', 'delete one', 'delete all'])(
    'says so, not "deleted", when there is no history any more with the page open: %s',
    async (what) => {
      await open();
      handle = (method, path) => (path.startsWith('/chats') ? fail(404, 'no-history') : server(method, path));
      if (what === 'open') {
        await click(/^Why was the checkout slow/);
      } else {
        await click(what === 'delete one' ? 'Delete “Is my website up?”' : 'Delete all conversations');
        await click(what === 'delete one' ? 'Delete' : 'Delete all');
      }
      expect(publish.mock.calls.map(([event]) => event.payload[0])).toEqual([
        'You can no longer see your conversations here',
      ]);
      noPanel();
      expect(screen.getByText('How can I help you today?')).toBeVisible();
      expect(screen.queryByRole('button', { name: 'History' })).not.toBeInTheDocument();
    }
  );

  it.each(['History', 'Try again'])('says so when %s finds no history any more, and keeps the chat', async (button) => {
    await open();
    await click(/^Why was the checkout slow/);
    if (button === 'Try again') {
      handle = (method, path) => (path === '/chats' ? fail(502, 'assistant-failed') : server(method, path));
      await click('History');
    }
    handle = (method, path) => (path.startsWith('/chats') ? fail(404, 'no-history') : server(method, path));
    await click(button);
    expect(publish.mock.calls.map(([event]) => event.payload[0])).toEqual([
      'You can no longer see your conversations here',
    ]);
    noPanel();
    expect(screen.queryByRole('button', { name: 'History' })).not.toBeInTheDocument();
    expect(screen.getAllByText(/checkout slow/)[0]).toBeVisible();
  });

  it('closes the question whether to delete when the history is found gone', async () => {
    await open();
    await click('Close panel');
    const list = new Subject<unknown>();
    handle = (method, path) => (path === '/chats' ? list : server(method, path));
    await click('History');
    await click('Delete “Is my website up?”');
    expect(screen.getByText('Delete this conversation?')).toBeVisible();
    await act(async () => list.error({ status: 404, data: { reason: 'no-history' } }));
    expect(screen.queryByText('Delete this conversation?')).not.toBeInTheDocument();
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('keeps the button when this Grafana cannot ask for a moment', async () => {
    await open();
    await click('Close panel');
    handle = () => fail(503, 'assistant-not-configured');
    await click('History');
    expect(panel().getByText('We could not load your conversations')).toBeVisible();
    expect(publish).not.toHaveBeenCalled();
  });

  it('does not say deleted when the API has no such route', async () => {
    await open();
    handle = (method, path) => (method === 'DELETE' ? fail(404, 'not-found') : server(method, path));
    await click('Delete “Is my website up?”');
    await click('Delete');
    expect(panel().queryByText('Conversation deleted')).not.toBeInTheDocument();
    expect(panel().getByText('We could not delete it')).toBeVisible();
    expect(panel().getByText('Is my website up?')).toBeVisible();
  });

  it('offers to try again when one could not be opened', async () => {
    await open();
    handle = (method, path) => (path.startsWith('/chats/') ? fail(502, 'assistant-failed') : server(method, path));
    await click(/^Why was the checkout slow/);
    expect(screen.getByText('We could not open this conversation')).toBeVisible();
    handle = server;
    await click('Try again');
    expect(screen.getByText('The payment service was slow.')).toBeVisible();
  });

  it('offers to try again when the list could not be loaded', async () => {
    render(<ChatView />);
    await settle();
    handle = (method, path) => (path === '/chats' ? fail(502, 'assistant-failed') : server(method, path));
    await click('History');
    expect(panel().getByText('We could not load your conversations')).toBeVisible();
    handle = server;
    await click('Try again');
    expect(panel().getAllByRole('listitem')).toHaveLength(2);
  });

  it('says that AI is off, and still opens earlier ones', async () => {
    status = 'ai-off';
    render(<ChatView />);
    await settle();
    expect(screen.getByText(/You get links that may help/)).toBeVisible();
    await click('History');
    expect(panel().getByText(/You can still open and delete earlier conversations/)).toBeVisible();
    await click(/^Why was the checkout slow/);
    expect(screen.getByText('Yes, one.')).toBeVisible();
  });

  it('says when only the newest are shown', async () => {
    kept = Array.from({ length: 100 }, (_, i) => ({ ...kept[0], id: `${i}`, title: `Question ${i}` }));
    messages = Array.from({ length: 200 }, (_, i) => ({ ...(messages[1] as object), id: `${i}` }));
    await open();
    expect(panel().getByText('Only your latest 100 conversations are listed.')).toBeVisible();
    await click(/^Question 0/);
    expect(screen.getByText('Only the newest 200 questions are shown.')).toBeVisible();
    expect(get).not.toHaveBeenCalled();
  });

  it.each([
    [404, 'no-history'],
    [503, 'assistant-not-configured'],
    [503, 'assistant-unavailable'],
    [502, 'assistant-failed'],
    [429, 'rate-limited'],
  ])('shows no button on %s %s', async (code, reason) => {
    handle = () => fail(code, reason);
    render(<ChatView />);
    await settle();
    expect(screen.queryByRole('button', { name: 'History' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
