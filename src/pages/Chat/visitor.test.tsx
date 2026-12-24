import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { Subject, of, throwError } from 'rxjs';
import { ChatView } from './ChatView';
import { EXAMPLES } from './assistant';
import { QUESTIONS_URL, toDemo } from './visitor';

const user = { isSignedIn: false, orgRole: 'Viewer', isGrafanaAdmin: false, language: 'en-US' };
const fetch = jest.fn();
const questions = jest.fn();
const start = jest.fn();
jest.mock('@grafana/runtime', () => ({
  config: {
    bootData: {
      get user() {
        return user;
      },
    },
    apps: {},
  },
  getBackendSrv: () => ({
    fetch: (o: { url: string }) => {
      if (o.url.endsWith('/ask')) {
        return fetch(o);
      }
      return o.url === '/start/questions.json' ? questions(o) : throwError(() => ({ status: 404, data: {} }));
    },
    get: async () => [],
  }),
  getAppEvents: () => ({ publish: jest.fn() }),
  getDataSourceSrv: () => ({ getList: () => [] }),
}));
jest.mock('./start/data', () => ({
  ...jest.requireActual('./start/data'),
  readStage: (now: number) => {
    start(now);
    return Promise.resolve('nothing');
  },
}));

const EN = ['Are all websites up?', 'Which website is the slowest?', 'Is any server short of memory?'];
const DE = [
  'Sind alle Websites erreichbar?',
  'Welche Website ist die langsamste?',
  'Hat ein Server zu wenig Speicher?',
];
const LINE = 'This is a live demo. Ask about the data you see here.';

const open = async () => {
  render(<ChatView />);
  await act(async () => {});
  await act(async () => {});
};
const examples = () =>
  within(screen.getByRole('group', { name: 'Example questions' }))
    .getAllByRole('button')
    .map((b) => b.textContent);

beforeEach(() => {
  Object.assign(user, { isSignedIn: false, language: 'en-US' });
  localStorage.clear();
  start.mockReset();
  fetch.mockReset();
  questions.mockReset().mockReturnValue(of({ status: 200, data: { en: EN, de: DE } }));
});

describe('a visitor of the demo', () => {
  it("reads that it is a demo and gets the first screen's questions", async () => {
    await open();
    expect(QUESTIONS_URL).toBe('/start/questions.json');
    expect(screen.getByText(LINE)).toBeVisible();
    expect(examples()).toEqual(EN);
    // Nothing to connect here, so the page does not look for a new customer's first data.
    expect(start).not.toHaveBeenCalled();
  });

  it('gets both in German where Grafana is in German', async () => {
    user.language = 'de-DE';
    await open();
    expect(screen.getByText('Das ist eine Live-Demo. Fragen Sie nach den Daten, die Sie hier sehen.')).toBeVisible();
    expect(examples()).toEqual(DE);
  });

  it('sees no customer examples before the demo answers, and nothing moves', async () => {
    const answer = new Subject<unknown>();
    questions.mockReturnValue(answer);
    await open();
    expect(screen.queryByRole('group')).not.toBeInTheDocument(); // Hidden, but it keeps the place.
    expect(screen.getByText(LINE)).not.toBeVisible();
    await act(async () => {
      answer.next({ status: 200, data: { en: EN } });
      answer.complete();
    });
    expect(examples()).toEqual(EN);
  });

  it.each([
    ['is not a demo', () => throwError(() => ({ status: 404 }))],
    ['sends something else', () => of({ status: 200, data: '<html></html>' })],
  ])('gets no examples and no demo line where the Grafana %s', async (_, reply) => {
    questions.mockReturnValue(reply());
    await open();
    expect(screen.getByLabelText('Ask Telopi AI')).toBeInTheDocument();
    expect(screen.queryByText(LINE)).not.toBeInTheDocument();
    for (const e of EXAMPLES) {
      expect(screen.queryByText(e)).not.toBeInTheDocument();
    }
  });

  it("reads one waiting time only when the day's questions are used up", async () => {
    fetch.mockReturnValue(throwError(() => ({ status: 429, data: { reason: 'rate-limited', retryAfter: 45000 } })));
    await open();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: EN[0] }));
    });
    await act(async () => {});
    expect(screen.getByRole('status')).toHaveTextContent('Please try again in 13 hours.');
    expect(screen.queryByText(/You can ask again/)).not.toBeInTheDocument();
  });

  it('gets the question at the top once its answer is there, so the answer is read from its start', async () => {
    const scroll = jest.fn();
    Element.prototype.scrollIntoView = scroll;
    const answer = new Subject<unknown>();
    fetch.mockReturnValue(answer);
    await open();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: EN[0] }));
    });
    expect(scroll).not.toHaveBeenCalled();
    await act(async () => {
      answer.next({ status: 200, data: { text: 'Yes.', suggestions: [] } });
      answer.complete();
    });
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    expect(scroll.mock.contexts[0]).toHaveTextContent(EN[0]);
  });
});

it('a customer with a login keeps the page as it was and asks the demo nothing', async () => {
  user.isSignedIn = true;
  await open();
  expect(questions).not.toHaveBeenCalled();
  expect(start).toHaveBeenCalled();
  expect(screen.queryByText(LINE)).not.toBeInTheDocument();
});

it('reads only what fits', () => {
  expect(toDemo({ en: ['  A?  ', 3, '', 'B?'] })?.questions).toEqual(['A?', 'B?']);
  expect(toDemo({ en: EN, de: [] }, 'de-DE')).toEqual({ line: LINE, questions: EN });
  expect(toDemo({ en: EN, de: DE }, 'en-US')?.questions).toEqual(EN);
  expect(toDemo({ en: 'A?' })).toBeUndefined();
  expect(toDemo(null)).toBeUndefined();
});
